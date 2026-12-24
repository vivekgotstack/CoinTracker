# CoinTracker

Track INR expenses separately for each organization. Registration is open. Each account owns its own organizations. Save your password in a password manager because there is no email reset service.

React runs on Vercel. The browser uses relative `/api` URLs. Vercel forwards those requests over HTTPS to Nginx on the VPS. Spring Boot listens on `127.0.0.1:8093` and stores the ledger in an embedded H2 file. Run one instance. No database service, Node runtime or Docker installation is required on the VPS.

## First deployment

### 1. Build and copy from Windows

The example API hostname is `cointracker-api.stackorcs.com`. Point the `cointracker-api` A record at the VPS public IPv4 address. If using another hostname, change `server_name` in `deploy/cointracker.nginx` and use the same name for Certbot and Vercel.

From the repository root with JDK 21+ and your SSH alias configured, run

```powershell
.\build.ps1 -BackendOnly
scp .\cointracker-backend\target\cointracker.jar .\deploy\cointracker.service .\deploy\cointracker.nginx contabo:~/
ssh contabo
```

### 2. Start the API on Ubuntu

Check `java -version`. If needed, install Java 21 with `sudo apt update && sudo apt install openjdk-21-jre-headless`. The following assumes host Nginx, Certbot with its Nginx plugin, and an available port 8093.

```bash
sudo install -d -m 0755 /opt/cointracker
sudo install -m 0644 ~/cointracker.jar /opt/cointracker/cointracker.jar
sudo install -m 0644 ~/cointracker.service /etc/systemd/system/cointracker.service
sudo systemctl daemon-reload
sudo systemctl enable --now cointracker
curl -fsS --retry 15 --retry-connrefused --retry-delay 2 http://127.0.0.1:8093/api/session
```

Expect JSON with `signedIn` set to false and a CSRF token. If startup fails, run `sudo journalctl -u cointracker -n 50 --no-pager`. systemd creates the private data directory automatically. Keep port 8093 on loopback.

### 3. Enable HTTPS once DNS resolves

```bash
sudo install -m 0644 ~/cointracker.nginx /etc/nginx/sites-available/cointracker
sudo ln -s /etc/nginx/sites-available/cointracker /etc/nginx/sites-enabled/cointracker
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx --redirect -d cointracker-api.stackorcs.com
curl -fsS https://cointracker-api.stackorcs.com/api/session
```

Use `/api/session` for the check. The API hostname deliberately returns 404 at `/`. The login limiter sees the connecting proxy IP, so users behind a shared proxy may share the same limit.

### 4. Connect Vercel

Push the project changes, then import the repo with **Root Directory** set to `cointracker-frontend`, **Framework** set to Vite, **Node.js** set to 24 and **Output Directory** set to `dist`. Set one environment variable for the deployment and redeploy after changes.

```text
COINTRACKER_API_ORIGIN=https://cointracker-api.stackorcs.com
```

Enter only the HTTPS origin, without `/api`. The rewrite in `vercel.ts` keeps the session cookie on the frontend hostname. No client API key or CORS allowlist is needed. For previews use a separate test origin to avoid writing to the live ledger.

On the Vercel URL, check `/api/session`, then open `/`, register, create an organization and add an expense. Reload to check the session and saved total. Sign out and back in to verify the ledger. Use the same frontend address on iPhone.

## Updating later

For a frontend change, deploy through Vercel. For a backend change, keep a recent backup and copy only the new JAR.

```powershell
.\build.ps1 -BackendOnly
scp .\cointracker-backend\target\cointracker.jar contabo:~/cointracker.jar
ssh contabo
```

```bash
sudo install -m 0644 ~/cointracker.jar /opt/cointracker/cointracker.jar.new &&
sudo mv /opt/cointracker/cointracker.jar.new /opt/cointracker/cointracker.jar &&
sudo systemctl restart cointracker
curl -fsS --retry 15 --retry-connrefused --retry-delay 2 http://127.0.0.1:8093/api/session
```

Leave the Nginx file modified by Certbot and the data folder in place. Sign in again after a restart. To move to a new VPS, restore the data first and either repoint DNS or update the Vercel origin and redeploy.

## Data and recovery

The service sets `COINTRACKER_DATA=/var/lib/cointracker`. H2 stores `ledger.mv.db` there with synchronous writes. Flyway applies migrations on startup. Amounts are integer paise. The app takes a consistent ZIP backup one minute after startup and hourly thereafter. It retains seven daily files in `backups/`. Keep protected copies of completed `ledger-YYYY-MM-DD.zip` files off the VPS. A local backup shares the disk with the live database.

For recovery, stop CoinTracker, preserve the existing data, extract a trusted backup into a fresh private directory and check that it contains `ledger.mv.db`. Restore the file with the service's read/write permissions before restarting. Verify the organization totals. Never overwrite a running database.

## Local development

Run `.\build.ps1` to install and check the frontend, build `dist`, run the Spring integration tests and package the backend separately. Start the API from the repository root in one PowerShell window.

```powershell
java -jar .\cointracker-backend\target\cointracker.jar --server.servlet.session.cookie.secure=false
```

In a second window run `cd cointracker-frontend` and `npm run dev`. Open the Vite URL. The local proxy targets port 8093. The cookie override is for local HTTP only. Local data defaults to `./data` relative to the Java working directory.

## On iPhone

Open the frontend HTTPS link in Safari. Tap Share, then **Add to Home Screen**. Turn on **Open as Web App** if shown and tap **Add**.

Tap **Add expense**, enter the amount and save. Dates default to today in India or the last day of a selected past month. Switch organizations using the name at the top. Tap a row to edit it. Restore deleted entries from **Settings → Deleted expenses**. **Reports → Export CSV** downloads the entire month.

Loading and saving require a connection. Retrying the same open form reuses its expense ID. If you closed the form after a network failure, check the list before entering it again.
