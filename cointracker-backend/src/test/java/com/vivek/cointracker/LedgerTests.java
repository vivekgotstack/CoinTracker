package com.vivek.cointracker;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.UUID;
import java.util.zip.ZipFile;

import jakarta.servlet.Filter;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.boot.SpringApplication;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.ConfigurableWebApplicationContext;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class LedgerTests {
    private static final String PASSWORD = "only-for-integration-tests";
    private static final String ORGS = "/api/organizations";
    private static final String EXPENSES = ORGS + "/1/expenses";
    private static final String SUMMARY = ORGS + "/1/summary";
    private static final String MONTH = "?month=2025-01";
    private final ObjectMapper mapper = new ObjectMapper();
    private MockMvc mvc;
    private MockHttpSession session;
    private String csrf;

    private ConfigurableWebApplicationContext start(Path dir) {
        return start(dir, "latest");
    }

    private ConfigurableWebApplicationContext start(Path dir, String target) {
        var ctx = (ConfigurableWebApplicationContext) SpringApplication.run(CointrackerApplication.class,
                "--spring.flyway.target=" + target, "--server.port=0", "--cointracker.data=" + dir.toAbsolutePath(),
                "--logging.level.root=WARN");
        mvc = MockMvcBuilders.webAppContextSetup(ctx)
                .addFilter(ctx.getBean("springSecurityFilterChain", Filter.class), "/*").build();
        return ctx;
    }

    private JsonNode request(MockHttpServletRequestBuilder request, int code) throws Exception {
        var result = mvc.perform(request.session(session).header("X-CSRF-TOKEN", csrf))
                .andExpect(status().is(code)).andReturn();
        byte[] bytes = result.getResponse().getContentAsByteArray();
        return bytes.length > 0 ? mapper.readTree(bytes) : null;
    }

    private void login(String username, boolean register) throws Exception {
        session = new MockHttpSession();
        csrf = "";
        var info = request(get("/api/session"), 200);
        assertFalse(info.get("signedIn").asBoolean());
        csrf = info.get("csrf").asString();
        if (register) {
            request(post("/api/register").param("username", username).param("password", PASSWORD), 204);
            request(post("/api/register").param("username", username).param("password", PASSWORD), 409);
            request(post("/api/login").param("username", username).param("password", "wrong"), 401);
        }
        request(post("/api/login").param("username", username).param("password", PASSWORD), 204);
        info = request(get("/api/session"), 200);
        assertTrue(info.get("signedIn").asBoolean());
        csrf = info.get("csrf").asString();
    }

    @Test
    void upgradeKeepsExistingExpenseAndRevision(@TempDir Path dir) throws Exception {
        try (var ctx = start(dir, "1")) {
            var db = ctx.getBean(JdbcClient.class);
            db.sql("INSERT INTO accounts VALUES('legacy','unused')").update();
            db.sql("INSERT INTO organizations(username,name) VALUES('legacy','HQ')").update();
            db.sql("""
                    INSERT INTO expenses(id, org_id, title, paise, category, payment, spent_on, revision)
                    VALUES(RANDOM_UUID(),1,'Taxi',7500,'Travel','Cash','2025-01-01',4)
                    """).update();
        }
        try (var ctx = start(dir)) {
            var db = ctx.getBean(JdbcClient.class);
            assertEquals(1, db.sql("""
                    SELECT COUNT(*) FROM expenses WHERE paise=7500 AND category='Travel'
                    AND revision=4 AND income_source IS NULL
                    """).query(Integer.class).single());
        }
    }

    @Test
    void incomeIsSeparateFromSpendingAndSurvivesRestore(@TempDir Path dir) throws Exception {
        try (var ctx = start(dir)) {
            login("income-owner", true);
            assertTrue(request(get("/api/session"), 200).get("incomeEnabled").asBoolean());
            request(post(ORGS).contentType("application/json").content("{\"name\":\"HQ\"}"), 200);
            String income = ORGS + "/1/income";
            String all = MONTH + "&includeIncome=true";
            var id = UUID.randomUUID();
            String sale = """
                    {"id":"%s","title":"Invoice","paise":12550,"category":"Sales",
                     "spentOn":"2025-01-16","payment":"Bank","note":"","revision":0,"income":true}
                    """.formatted(id);
            request(post(EXPENSES).contentType("application/json").content(sale), 400);
            for (int i = 0; i < 2; i++) request(post(income).contentType("application/json").content(sale), 200);
            String cost = sale.replace(id.toString(), UUID.randomUUID().toString()).replace("Sales", "Office")
                    .replace("12550", "700").replace("true", "false");
            request(post(EXPENSES).contentType("application/json").content(cost), 200);
            assertEquals(1, request(get(EXPENSES + MONTH), 200).get("expenses").size());
            assertEquals(2, request(get(EXPENSES + all), 200).get("expenses").size());
            var summary = request(get(SUMMARY + all), 200);
            assertEquals(700, summary.get("total").asLong());
            assertEquals(700, summary.get("daily").get(15).asLong());
            assertEquals(12550, summary.get("incomeTotal").asLong());
            assertEquals(1, summary.get("incomePayments").get("Bank").get("count").asInt());
            assertEquals(700, request(get(SUMMARY + "?month=2025-02"), 200).get("previousTotal").asLong());
            String item = income + "/" + id;
            String edit = sale.replace("12550", "2900").replace("Sales", "Services");
            request(put(item).contentType("application/json").content(edit), 200);
            request(put(item).contentType("application/json").content(edit), 409);
            request(delete(EXPENSES + "/" + id + "?revision=1"), 409);
            request(delete(item + "?revision=1"), 200);
            assertEquals(0, request(get(SUMMARY + all), 200).get("incomeCount").asInt());
            assertTrue(request(get(ORGS + "/1/trash"), 200).isEmpty());
            var deleted = request(get(ORGS + "/1/trash?includeIncome=true"), 200).get(0);
            assertTrue(deleted.get("income").asBoolean());
            assertEquals("Services", deleted.get("category").asString());
            request(post(item + "/restore?revision=2"), 200);
            assertEquals(2900, request(get(SUMMARY + all), 200).get("incomeTotal").asLong());
            login("another-owner", true);
            request(post(income).contentType("application/json").content(sale), 404);
        }
    }

    @Test
    void healthProbeNeedsNoAuthenticationAndCreatesNoSession(@TempDir Path dir) throws Exception {
        try (var ctx = start(dir)) {
            var probe = mvc.perform(get("/api/health"))
                    .andExpect(status().isOk())
                    .andExpect(header().doesNotExist("Set-Cookie"))
                    .andReturn();
            assertNull(probe.getRequest().getSession(false));
            assertEquals("{\"status\":\"UP\"}", probe.getResponse().getContentAsString());
            mvc.perform(get(ORGS)).andExpect(status().isUnauthorized());
        }
    }

    @Test
    void summaryCountsAllActiveRowsButOnlyReturnsSixExpenses(@TempDir Path dir) throws Exception {
        try (var ctx = start(dir)) {
            mvc.perform(get("/api/session")).andExpect(status().isOk())
                    .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("no-store")));
            mvc.perform(get(SUMMARY + MONTH)).andExpect(status().isUnauthorized());
            login("summary-owner", true);
            for (var org : new String[]{"HQ", "Branch"}) {
                request(post(ORGS).contentType("application/json").content("{\"name\":\"" + org + "\"}"), 200);
            }
            request(get(SUMMARY + "?month=2025-13"), 400);
            var db = ctx.getBean(JdbcClient.class);
            String insert = """
                    INSERT INTO expenses(id,org_id,title,paise,category,payment,spent_on,deleted)
                    VALUES(RANDOM_UUID(),?,'Receipt',?,?,?,?,?)
                    """;
            for (int day = 1; day <= 8; day++) {
                db.sql(insert).params(1, 101L, "Food", "UPI", LocalDate.of(2025, 1, day), false).update();
            }
            db.sql(insert).params(1, 299L, "Travel", "Cash", "2025-01-08", false).update();
            db.sql(insert).params(1, 700L, "Office", "Bank", "2024-12-31", false).update();
            db.sql(insert).params(1, 999L, "Office", "Bank", "2025-01-31", true).update();
            db.sql(insert).params(1, 999L, "Office", "Bank", "2025-02-01", false).update();
            db.sql(insert).params(2, 999L, "Office", "Bank", "2025-01-08", false).update();
            var summary = request(get(SUMMARY + MONTH), 200);
            var rows = request(get(EXPENSES + MONTH), 200).get("expenses");
            assertEquals(9, rows.size());
            assertEquals(6, summary.get("expenses").size());
            for (int i = 0; i < 6; i++) assertEquals(rows.get(i), summary.get("expenses").get(i));
            assertEquals(9, summary.get("count").asInt());
            assertEquals(1107, summary.get("total").asLong());
            assertEquals(700, summary.get("previousTotal").asLong());
            assertEquals(31, summary.get("daily").size());
            assertEquals(400, summary.get("daily").get(7).asLong());
            assertEquals(0, summary.get("daily").get(30).asLong());
            assertEquals(808, summary.get("categories").get("Food").asLong());
            assertEquals(8, summary.get("payments").get("UPI").get("count").asInt());
            assertEquals(299, summary.get("payments").get("Cash").get("paise").asLong());
            var empty = request(get(SUMMARY + "?month=2024-02"), 200);
            assertEquals(29, empty.get("daily").size());
            assertEquals(0, empty.get("total").asLong());
            assertTrue(empty.get("expenses").isEmpty());
        }
    }

    @Test
    void accountWorkflowAndRecovery(@TempDir Path dir) throws Exception {
        var id = UUID.randomUUID();
        String expense = """
                {"id":"%s","title":"Petrol","paise":150025,"category":"Travel",
                 "spentOn":"2025-01-16","payment":"UPI","note":"Trip","revision":0}
                """.formatted(id);
        String item = EXPENSES + "/" + id;
        LocalDate today = LocalDate.now(LedgerController.INDIA);
        try (var ctx = start(dir)) {
            mvc.perform(get(ORGS)).andExpect(status().isUnauthorized());
            login("owner", true);
            mvc.perform(post(ORGS).session(session)).andExpect(status().isForbidden());
            assertEquals(0, request(get(ORGS), 200).size());
            request(post(ORGS).contentType("application/json").content("{\"name\":\"  \"}"), 400);
            for (String name : new String[]{"Office","Studio","office"}) {
                request(post(ORGS).contentType("application/json").content("{\"name\":\"" + name + "\"}"),
                        name.equals("office") ? 409 : 200);
            }
            request(put(ORGS + "/2").contentType("application/json").content("{\"name\":\"Branch\"}"), 200);
            assertEquals("Branch", request(get(ORGS), 200).get(1).get("name").asString());
            for (String invalid : new String[]{expense.replace("150025", "0"), expense.replace("150025", "10.1"), expense.replace("UPI", "invalid"),
                    expense.replace("2025-01-16", "2999-01-16")}) {
                request(post(EXPENSES).contentType("application/json").content(invalid), 400);
            }
            request(post(EXPENSES).contentType("application/json").content(expense), 200);
            request(post(EXPENSES).contentType("application/json").content(expense), 200);
            var rows = request(get(EXPENSES + MONTH), 200).get("expenses");
            assertEquals(1, rows.size());
            assertEquals("2025-01-16", rows.get(0).get("spentOn").asString());
            assertEquals(150025, rows.get(0).get("paise").asLong());
            assertEquals(0, request(get(ORGS + "/2/expenses" + MONTH), 200).get("expenses").size());
            request(delete(ORGS + "/2/expenses/" + id + "?revision=0"), 409);
            request(put(item).contentType("application/json").content(expense.replace("150025","340011")), 200);
            request(put(item).contentType("application/json").content(expense), 409);
            var feb = request(get(EXPENSES + "?month=2025-02"), 200);
            assertEquals(340011, feb.get("previousTotal").asLong());
            assertEquals(0, feb.get("expenses").size());
            request(delete(item + "?revision=1"), 200);
            assertEquals(0, request(get(EXPENSES + MONTH), 200).get("expenses").size());
            assertEquals(1, request(get(ORGS + "/1/trash"), 200).size());
            request(post(item + "/restore?revision=2"), 200);
            assertEquals(0, request(get(ORGS + "/1/trash"), 200).size());
            request(post("/api/logout"), 204);
            mvc.perform(get(ORGS)).andExpect(status().isUnauthorized());

            login("second", true);
            assertEquals(0, request(get(ORGS), 200).size());
            request(get(SUMMARY + MONTH), 404);
            request(get(EXPENSES + MONTH), 404);
            request(get(ORGS + "/1/trash"), 404);
            request(put(ORGS + "/1").contentType("application/json").content("{\"name\":\"Wrong\"}"), 404);
            request(post(EXPENSES).contentType("application/json").content(expense), 404);
            request(put(item).contentType("application/json").content(expense), 404);
            request(delete(item + "?revision=3"), 404);
            request(post(item + "/restore?revision=3"), 404);
            request(post(ORGS).contentType("application/json").content("{\"name\":\"Office\"}"), 200);
            assertEquals(1, request(get(ORGS), 200).size());
            var backups = ctx.getBean(Backups.class);
            for (int i = 7; i >= 0; i--) backups.save(today.minusDays(i));
            backups.save(today);
            try (var files = Files.list(dir.resolve("backups"))) { assertEquals(7, files.count()); }
        }
        assertTrue(Files.size(dir.resolve("ledger.mv.db")) > 0);
        Path restored = Files.createDirectory(dir.resolve("restored"));
        try (var zip = new ZipFile(dir.resolve("backups/ledger-" + today + ".zip").toFile());
             var in = zip.getInputStream(zip.getEntry("ledger.mv.db"))) {
            Files.copy(in, restored.resolve("ledger.mv.db"));
        }
        for (var database : new Path[]{dir, restored}) {
            try (var ctx = start(database)) {
                assertEquals(3, ctx.getBean(JdbcClient.class).sql("select count(*) from organizations").query(Integer.class).single());
                login("owner", false);
                var saved = request(get(EXPENSES + MONTH), 200).get("expenses").get(0);
                assertEquals(id.toString(), saved.get("id").asString());
                assertEquals(340011, saved.get("paise").asLong());
            }
        }
    }
}
