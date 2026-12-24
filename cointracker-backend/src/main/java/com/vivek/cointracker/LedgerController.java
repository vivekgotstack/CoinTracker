package com.vivek.cointracker;

import java.security.Principal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
class LedgerController {
    static final ZoneId INDIA = ZoneId.of("Asia/Kolkata");
    private final JdbcClient db;

    LedgerController(JdbcClient db) {
        this.db = db;
    }

    private String username() {
        return SecurityContextHolder.getContext().getAuthentication().getName();
    }

    record Session(boolean signedIn, String csrf, String username) {}
    record Organization(long id, String name) {}
    record OrgName(@NotBlank @Size(max = 80) String name) {}
    record Expense(UUID id, String title, long paise, String category, String payment, LocalDate spentOn,
                   String note, int revision) {}
    record Entry(@NotNull UUID id, @NotBlank @Size(max = 100) String title,
                 @Min(1) @Max(99999999999L) long paise,
                 @NotNull @Pattern(regexp = "Office|Travel|Food|Bills|Marketing|Salaries|Other") String category,
                 @NotNull @Pattern(regexp = "UPI|Cash|Card|Bank") String payment,
                 @NotNull LocalDate spentOn, @NotNull @Size(max = 400) String note, @Min(0) int revision) {}
    record Statement(List<Expense> expenses, long previousTotal) {}
    record PaymentTotal(int count, long paise) {
        PaymentTotal plus(PaymentTotal other) {
            return new PaymentTotal(count + other.count, paise + other.paise);
        }
    }
    record Summary(List<Expense> expenses, long previousTotal, long total, int count, long[] daily,
                   Map<String, Long> categories, Map<String, PaymentTotal> payments) {}
    private record SpendGroup(LocalDate spentOn, String category, String payment, int entries, long paise) {}

    // Unlike /session, a container probe must not allocate a session or CSRF token.
    @GetMapping("/health")
    Map<String, String> health() {
        db.sql("SELECT 1").query(Integer.class).single();
        return Map.of("status", "UP");
    }

    @GetMapping("/session")
    Session session(Principal user, CsrfToken token) {
        return new Session(user != null, token.getToken(), user == null ? null : user.getName());
    }

    @GetMapping("/organizations")
    List<Organization> organizations() {
        return db.sql("SELECT id, name FROM organizations WHERE username = ? ORDER BY id").param(username()).query(Organization.class).list();
    }

    @PostMapping("/organizations")
    @Transactional
    Organization create(@Valid @RequestBody OrgName input) {
        String name = input.name().strip();
        db.sql("INSERT INTO organizations (username, name) VALUES (?, ?)").params(username(), name).update();
        return db.sql("SELECT id, name FROM organizations WHERE username = ? AND name = ?").params(username(), name).query(Organization.class).single();
    }

    @PutMapping("/organizations/{org}")
    Organization rename(@PathVariable long org, @Valid @RequestBody OrgName input) {
        String name = input.name().strip();
        if (db.sql("UPDATE organizations SET name = ? WHERE id = ? AND username = ?").params(name, org, username()).update() != 1) {
            throw new MissingOrganization();
        }
        return new Organization(org, name);
    }

    private void requireOrg(long id) {
        if (!db.sql("SELECT EXISTS(SELECT 1 FROM organizations WHERE id = ? AND username = ?)").params(id, username()).query(Boolean.class).single()) {
            throw new MissingOrganization();
        }
    }

    private static final String EXPENSES = """
            SELECT id, title, paise, category, payment, spent_on, note, revision
            FROM expenses WHERE org_id = ?
            """;

    private static final String MONTHLY = """
            AND deleted = FALSE AND spent_on >= ? AND spent_on < ?
            """;
    private static final String ORDERED = EXPENSES + MONTHLY + "ORDER BY spent_on DESC, created_at DESC, id";

    private LocalDate startOfMonth(long org, String month) {
        requireOrg(org);
        if (!month.matches("20[0-9]{2}-(0[1-9]|1[0-2])")) throw new IllegalArgumentException();
        return YearMonth.parse(month).atDay(1);
    }

    private long previousTotal(long org, LocalDate start) {
        return db.sql("SELECT COALESCE(SUM(paise), 0) FROM expenses WHERE org_id = ? " + MONTHLY)
                .params(org, start.minusMonths(1), start).query(Long.class).single();
    }

    @GetMapping("/organizations/{org}/expenses")
    Statement month(@PathVariable long org, @RequestParam String month) {
        LocalDate start = startOfMonth(org, month);
        var entries = db.sql(ORDERED).params(org, start, start.plusMonths(1)).query(Expense.class).list();
        return new Statement(entries, previousTotal(org, start));
    }

    @GetMapping("/organizations/{org}/summary")
    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    Summary summary(@PathVariable long org, @RequestParam String month) {
        LocalDate start = startOfMonth(org, month);
        LocalDate end = start.plusMonths(1);
        var recent = db.sql(ORDERED + " FETCH FIRST 6 ROWS ONLY")
                .params(org, start, end).query(Expense.class).list();
        // Aggregate before reading into Java, so notes and titles stay out of the totals query.
        var groups = db.sql("""
                SELECT spent_on, category, payment, COUNT(*) AS entries, SUM(paise) AS paise
                FROM expenses WHERE org_id = ?
                """ + MONTHLY + "GROUP BY spent_on, category, payment")
                .params(org, start, end).query(SpendGroup.class).list();
        long[] daily = new long[start.lengthOfMonth()];
        var categories = new HashMap<String, Long>();
        var payments = new HashMap<String, PaymentTotal>();
        long total = 0;
        int count = 0;
        for (var group : groups) {
            total += group.paise();
            count += group.entries();
            daily[group.spentOn().getDayOfMonth() - 1] += group.paise();
            categories.merge(group.category(), group.paise(), Long::sum);
            payments.merge(group.payment(), new PaymentTotal(group.entries(), group.paise()), PaymentTotal::plus);
        }
        return new Summary(recent, previousTotal(org, start), total, count, daily, categories, payments);
    }

    @GetMapping("/organizations/{org}/trash")
    List<Expense> trash(@PathVariable long org) {
        requireOrg(org);
        return db.sql(EXPENSES + "AND deleted = TRUE ORDER BY spent_on DESC, created_at DESC")
                .param(org).query(Expense.class).list();
    }

    private void validate(Entry entry) {
        if (entry.spentOn().isAfter(LocalDate.now(INDIA)) || entry.spentOn().getYear() < 2000) {
            throw new IllegalArgumentException();
        }
    }

    @PostMapping("/organizations/{org}/expenses")
    @Transactional
    void add(@PathVariable long org, @Valid @RequestBody Entry entry) {
        requireOrg(org);
        validate(entry);
        // A retry after a lost response must never insert the same expense twice.
        var existing = db.sql(EXPENSES + "AND deleted = FALSE AND id = ?")
                .params(org, entry.id()).query(Expense.class).optional();
        if (existing.isPresent()) {
            var expected = new Expense(entry.id(), entry.title().strip(), entry.paise(), entry.category(),
                    entry.payment(), entry.spentOn(), entry.note().strip(), 0);
            if (existing.get().equals(expected)) return;
            throw new StaleEntry();
        }
        db.sql("""
                INSERT INTO expenses(id, org_id, title, paise, category, payment, spent_on, note)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """).params(entry.id(), org, entry.title().strip(), entry.paise(), entry.category(),
                entry.payment(), entry.spentOn(), entry.note().strip()).update();
    }

    @PutMapping("/organizations/{org}/expenses/{id}")
    void edit(@PathVariable long org, @PathVariable UUID id, @Valid @RequestBody Entry entry) {
        validate(entry);
        requireOrg(org);
        if (!id.equals(entry.id())) throw new IllegalArgumentException();
        int count = db.sql("""
                UPDATE expenses SET title=?, paise=?, category=?, payment=?, spent_on=?, note=?, revision=revision+1
                WHERE org_id=? AND id=? AND revision=? AND deleted=FALSE
                """).params(entry.title().strip(), entry.paise(), entry.category(), entry.payment(), entry.spentOn(),
                        entry.note().strip(), org, id, entry.revision()).update();
        if (count != 1) throw new StaleEntry();
    }

    @DeleteMapping("/organizations/{org}/expenses/{id}")
    void remove(@PathVariable long org, @PathVariable UUID id, @RequestParam int revision) {
        setDeleted(org, id, revision, true);
    }

    @PostMapping("/organizations/{org}/expenses/{id}/restore")
    void restore(@PathVariable long org, @PathVariable UUID id, @RequestParam int revision) {
        setDeleted(org, id, revision, false);
    }

    private void setDeleted(long org, UUID id, int revision, boolean deleted) {
        requireOrg(org);
        int count = db.sql("""
                UPDATE expenses SET deleted=?, revision=revision+1
                WHERE org_id=? AND id=? AND revision=? AND deleted=?
                """).params(deleted, org, id, revision, !deleted).update();
        if (count != 1) throw new StaleEntry();
    }

    @ResponseStatus(HttpStatus.NOT_FOUND)
    private static class MissingOrganization extends RuntimeException {}
    private static class StaleEntry extends RuntimeException {}

    @ExceptionHandler(IllegalArgumentException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    void invalid() {}

    @ExceptionHandler({DuplicateKeyException.class, StaleEntry.class})
    ResponseEntity<Map<String, String>> conflict(RuntimeException ex) {
        String message = ex instanceof DuplicateKeyException
                ? "This entry already exists. Check the name or refresh the list."
                : "This expense has changed. Close this form and refresh before trying again.";
        return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("message", message));
    }
}
