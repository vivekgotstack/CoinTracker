FROM maven:3.9-eclipse-temurin-21-alpine AS build
WORKDIR /build
COPY pom.xml .
COPY src ./src
RUN --mount=type=cache,target=/root/.m2 mvn -B -ntp verify

FROM eclipse-temurin:21-jre-alpine
RUN addgroup -S -g 10001 cointracker \
    && adduser -S -D -H -u 10001 -G cointracker cointracker \
    && mkdir -p /opt/cointracker/data \
    && chown cointracker:cointracker /opt/cointracker/data
WORKDIR /app
COPY --from=build /build/target/cointracker.jar /app/cointracker.jar
USER 10001:10001
ENV SERVER_ADDRESS=0.0.0.0 COINTRACKER_DATA=/opt/cointracker/data
EXPOSE 8093
HEALTHCHECK --interval=20s --timeout=5s --start-period=45s --retries=3 \
    CMD wget -q -O /dev/null http://127.0.0.1:8093/api/health || exit 1
ENTRYPOINT ["java", "-Xmx192m", "-XX:+ExitOnOutOfMemoryError", "-jar", "/app/cointracker.jar"]
