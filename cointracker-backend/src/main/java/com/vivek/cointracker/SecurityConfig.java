package com.vivek.cointracker;

import java.io.IOException;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Deque;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.filter.OncePerRequestFilter;

@Configuration
class SecurityConfig {
    @Bean
    PasswordEncoder encoder() {
        return new BCryptPasswordEncoder(12);
    }

    @Bean
    SecurityFilterChain security(HttpSecurity http) throws Exception {
        return http.authorizeHttpRequests(rules -> rules
                    .requestMatchers("/api/session", "/api/login", "/api/register", "/", "/index.html", "/assets/**",
                            "/manifest.webmanifest", "/wallet.svg", "/sw.js", "/offline.html", "/offline.css",
                            "/apple-touch-icon.png", "/icon-192.png", "/icon-512.png", "/error").permitAll()
                    .anyRequest().authenticated())
                .requestCache(cache -> cache.disable())
                .headers(h -> h.contentSecurityPolicy(c -> c.policyDirectives(
                    "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")))
                .exceptionHandling(e -> e.authenticationEntryPoint((req, res, ex) -> res.setStatus(401)))
                .addFilterBefore(new LoginLimit(), UsernamePasswordAuthenticationFilter.class)
                .formLogin(form -> form.loginProcessingUrl("/api/login")
                    .successHandler((req, res, auth) -> res.setStatus(204))
                    .failureHandler((req, res, ex) -> res.setStatus(401)))
                .logout(logout -> logout.logoutUrl("/api/logout")
                    .deleteCookies("COINTRACKER").logoutSuccessHandler((req, res, auth) -> res.setStatus(204)))
                .build();
    }

    private static class LoginLimit extends OncePerRequestFilter {
        private record Attempt(String address, long time) {}
        private final Deque<Attempt> attempts = new ArrayDeque<>();

        private synchronized boolean allow(String address) {
            long now = System.nanoTime();
            while (!attempts.isEmpty() && now - attempts.getFirst().time() >= Duration.ofMinutes(1).toNanos()) {
                attempts.removeFirst();
            }
            if (attempts.size() >= 120 || attempts.stream().filter(a -> a.address().equals(address)).count() >= 12) {
                return false;
            }
            attempts.addLast(new Attempt(address, now));
            return true;
        }

        @Override
        protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
                throws ServletException, IOException {
            String path = request.getRequestURI();
            if ("POST".equals(request.getMethod()) && ("/api/login".equals(path) || "/api/register".equals(path))
                    && !allow(request.getRemoteAddr())) {
                response.setStatus(429);
                return;
            }
            chain.doFilter(request, response);
        }
    }
}
