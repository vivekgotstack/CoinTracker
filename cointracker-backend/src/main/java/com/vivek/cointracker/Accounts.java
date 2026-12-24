package com.vivek.cointracker;

import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Map;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.userdetails.*;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.*;

@RestController
class Accounts implements UserDetailsService {
    private final JdbcClient db;
    private final PasswordEncoder encoder;

    Accounts(JdbcClient db, PasswordEncoder encoder) {
        this.db = db;
        this.encoder = encoder;
    }

    @Override
    public UserDetails loadUserByUsername(String username) {
        String name = username.strip().toLowerCase(Locale.ROOT);
        String hash = db.sql("SELECT password_hash FROM accounts WHERE username = ?")
                .param(name).query(String.class).optional()
                .orElseThrow(() -> new UsernameNotFoundException("Account unavailable"));
        return User.withUsername(name).password(hash).roles("USER").build();
    }

    @PostMapping("/api/register")
    ResponseEntity<?> register(@RequestParam String username, @RequestParam String password) {
        String name = username.strip().toLowerCase(Locale.ROOT);
        if (!name.matches("[a-z0-9][a-z0-9._-]{2,39}") || password.strip().length() < 12
                || password.getBytes(StandardCharsets.UTF_8).length > 72) {
            return ResponseEntity.badRequest().build();
        }
        try {
            db.sql("INSERT INTO accounts(username, password_hash) VALUES (?, ?)")
                    .params(name, encoder.encode(password)).update();
            return ResponseEntity.noContent().build();
        } catch (DuplicateKeyException ex) {
            return ResponseEntity.status(409).body(Map.of("message", "Username taken. Pick another or sign in."));
        }
    }
}
