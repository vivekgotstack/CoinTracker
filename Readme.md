# CoinTracker

Record INR expenses separately for each organization. Anyone can register with a username and password. Each account has its own organizations. Keep your password in a password manager. There is no email reset service.

## Use it on iPhone

Open the HTTPS link in Safari. Tap Share, then **Add to Home Screen**. Turn on **Open as Web App** if shown and tap **Add**. Launch CoinTracker from its icon, create an account and enter the first organization name.

Tap **Add expense**, enter the amount and save. The date defaults to today in India for the current month. For a past month it defaults to the last day of that month. Use the organization name at the top to switch or create another organization. Tap an expense to edit it. Restore mistakes in **Settings → Deleted expenses**. **Reports → Export CSV** downloads the selected month.

Saving and loading require a connection. The app only confirms a save after the server responds. Retrying the same open form reuses its expense ID. If you closed the form during a connection failure, check the list before entering it again.

## Run the built JAR locally

Requires Java 21 or later. From the repository root in PowerShell run

```powershell
java -jar .\cointracker-backend\target\cointracker.jar --server.servlet.session.cookie.secure=false
```

Open [localhost:8093](http://localhost:8093). The cookie flag is for local HTTP only. Keep the same working directory or set `COINTRACKER_DATA` to a fixed absolute directory before starting Java. A fresh folder starts an empty ledger.

## Build from source

Use JDK 21+, Node.js 24 and npm. The PowerShell build installs the frontend dependencies, checks the UI code, builds the static files, runs the Spring integration tests and packages them together. It uses installed Maven or the bundled wrapper.

```powershell
.\build.ps1
```

Only deploy `cointracker-backend/target/cointracker.jar`. Node, Maven, a database server and the source tree are unnecessary on the VPS.

## VPS

Use a dedicated hostname, a Java 21 runtime and one application instance. Keep the JAR in `/opt/cointracker` and the database outside that directory. A systemd unit such as `/etc/systemd/system/cointracker.service` can manage the data folder.

```ini
[Unit]
Description=CoinTracker
After=network.target

[Service]
DynamicUser=yes
StateDirectory=cointracker
StateDirectoryMode=0700
UMask=0077
WorkingDirectory=/opt/cointracker
Environment=COINTRACKER_DATA=/var/lib/cointracker
ExecStart=/usr/bin/java -Xmx192m -jar /opt/cointracker/cointracker.jar
Restart=on-failure
RestartSec=5
NoNewPrivileges=yes
PrivateTmp=yes

[Install]
WantedBy=multi-user.target
```

Run `sudo systemctl daemon-reload` and `sudo systemctl enable --now cointracker`. Use a separate Nginx site and issue HTTPS with Certbot. Replace the example hostname with your DNS name. Only share the HTTPS address. Leave secure cookies enabled.

```nginx
server {
    listen 80;
    server_name expenses.example.com;
    client_max_body_size 32k;
    location / {
        proxy_pass http://127.0.0.1:8093;
        proxy_set_header Host $host;
        proxy_set_header Forwarded "";
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header X-Forwarded-Port $server_port;
        proxy_set_header X-Forwarded-Prefix "";
    }
}
```

After enabling that site run `sudo nginx -t && sudo systemctl reload nginx`, then `sudo certbot --nginx -d expenses.example.com`. Registration is open to anyone who can reach that hostname. Sign in again after any restart.

## Data and recovery

H2 persists to `ledger.mv.db` with synchronous writes. Flyway applies schema migrations at startup. Amounts are integer paise. The application takes a consistent ZIP backup one minute after startup and hourly thereafter, retaining the last seven daily files in `backups/`. Schedule protected copies of completed ZIPs off the VPS. Local backups share the disk with the live database.

To restore, stop CoinTracker, preserve the current data directory, and extract a trusted backup into a fresh directory. Check that it contains `ledger.mv.db`. Point `COINTRACKER_DATA` to the restored directory with the service's private read/write permissions, restart and verify totals. Avoid extracting over a live database. Always take a backup before upgrading.

The integration test covers signup, authentication, organization ownership, duplicate saves, edit conflicts, monthly totals, delete and restore, database reopening, ZIP recovery and retention.
