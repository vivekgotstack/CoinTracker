package com.vivek.cointracker;

import java.io.IOException;
import java.nio.file.*;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.concurrent.TimeUnit;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
class Backups {
    private static final Logger log = LoggerFactory.getLogger(Backups.class);
    private final JdbcTemplate db;
    private final Path directory;

    Backups(JdbcTemplate db, @Value("${cointracker.data}") String root) {
        this.db = db;
        this.directory = Path.of(root).toAbsolutePath().normalize().resolve("backups");
    }

    // H2 copies the open database consistently. Only replace a good backup after success.
    @Scheduled(initialDelay = 1, fixedDelay = 60, timeUnit = TimeUnit.MINUTES)
    void scheduled() throws IOException {
        save(LocalDate.now(LedgerController.INDIA));
    }

    synchronized void save(LocalDate date) throws IOException {
        Files.createDirectories(directory);
        var temp = directory.resolve("pending.zip");
        var target = directory.resolve("ledger-" + date + ".zip");
        db.execute("BACKUP TO '" + temp.toString().replace("'", "''") + "'");
        Files.move(temp, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        try (var paths = Files.list(directory)) {
            var old = paths.filter(p -> p.getFileName().toString().matches("ledger-[0-9]{4}-[0-9]{2}-[0-9]{2}[.]zip"))
                    .sorted(Comparator.reverseOrder()).skip(7).toList();
            for (var path : old) Files.delete(path);
        }
        log.info("Ledger backup completed for {}", date);
    }
}
