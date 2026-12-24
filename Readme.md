# CoinTracker

Track INR expenses separately for each organization. Registration is open. Each account owns its own organizations. Save your password in a password manager because there is no email reset service.

React runs on Vercel. Vercel forwards the browser's `/api` requests over HTTPS to host Nginx. Docker exposes the API only on `127.0.0.1:8093`. One Spring Boot container uses embedded H2, with the ledger and backups under `/opt/cointracker/data` on the VPS.

## First deployment with GHCR

[Publish CoinTracker backend](https://github.com/vivekgotstack/CoinTracker/actions/workflows/publish-backend.yml) runs on backend changes to `main` or **Run workflow** on `main`. It runs the Spring tests, builds the Java 21 image and starts it with Compose on a GitHub runner. After the API and the H2 data file pass checks, the workflow publishes `ghcr.io/vivekgotstack/cointracker-backend` tagged with the full commit SHA and `latest`. It uses GitHub's built-in token. The VPS updates only when you pull an image.

### 1. Copy two files from Windows

Run from the repository root. The VPS needs Docker with Compose v2.24+ and host Nginx with Certbot. The JRE is in the image.

```powershell
scp .\deploy\compose.yaml .\deploy\cointracker.nginx contabo:~/
ssh contabo
```

### 2. Start the backend on Ubuntu

For a fresh deployment, check that port 8093 is free and wait for the first workflow to pass. If you already have a live JAR or database, preserve it and migrate the ledger before starting this container. Never run two instances against one H2 file.

```bash
sudo install -d -m 0755 /opt/cointracker
sudo install -m 0644 ~/compose.yaml /opt/cointracker/compose.yaml
cd /opt/cointracker
sudo install -d -m 0700 -o 10001 -g 10001 data
```

If Docker is already signed in to GHCR with access to this package, skip login. Otherwise run `sudo docker login ghcr.io -u vivekgotstack` and paste a GitHub personal access token (classic) with `read:packages` at the password prompt. Keep it out of the repo and the app's environment.

```bash
sudo docker compose up -d --pull always --wait backend
curl -fsS http://127.0.0.1:8093/api/health
```

Expect `{"status":"UP"}`. If startup fails, run `sudo docker compose logs --tail=80 backend`. Compose sets the address, port and data directory. Other Spring settings can optionally go in `/opt/cointracker/.env`. A fresh installation needs no environment file. Keep the datasource URL at its default so it follows the data directory.

### 3. Enable HTTPS

Point the `cointracker-api` A record for `stackorcs.com` to the VPS public IPv4 address. If you use a different hostname, update `server_name` in the Nginx file and use that name for Certbot and Vercel. For first installation after DNS resolves, run

```bash
sudo install -m 0644 ~/cointracker.nginx /etc/nginx/sites-available/cointracker
sudo ln -s /etc/nginx/sites-available/cointracker /etc/nginx/sites-enabled/cointracker
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx --redirect -d cointracker-api.stackorcs.com
curl -fsS https://cointracker-api.stackorcs.com/api/health
```

The API hostname returns 404 at `/`. The login limiter sees the connecting proxy IP, so users behind a shared proxy may share the same limit.

### 4. Connect Vercel

Push the project changes, then import the repo with **Root Directory** set to `cointracker-frontend`, **Framework** set to Vite, **Node.js** set to 24 and **Output Directory** set to `dist`. Set one environment variable for the deployment and redeploy after changes.

```text
COINTRACKER_API_ORIGIN=https://cointracker-api.stackorcs.com
```

Enter only the HTTPS origin, without `/api`. The rewrite in `vercel.ts` keeps the session cookie on the frontend hostname. No client API key or CORS allowlist is needed. For previews use a separate test origin to avoid writing to the live ledger.

On the Vercel URL, check `/api/session`, then open `/`, register, create an organization and add an expense. Reload to check the session and saved total. Sign out and back in to verify the ledger. Use the same frontend address on iPhone.

## Updating later

For backend releases, wait for the workflow to pass, check that you have a recent backup, then run

```bash
cd /opt/cointracker
sudo docker compose up -d --pull always --wait backend
```

To pin a particular release, put `COINTRACKER_TAG=<full commit SHA>` in `/opt/cointracker/.env` before running the command. Remove the override to return to `latest`. Check database migration compatibility before rolling back. If the Compose file changes, copy the updated file too. Keep the data directory and the Nginx file modified by Certbot in place. Sign in again after a restart.

## Data and recovery

The directory `/opt/cointracker/data` is mounted at the same path inside the container. H2 stores `ledger.mv.db` there with synchronous writes. Flyway applies migrations on startup. Amounts are integer paise. The app takes a consistent ZIP backup one minute after startup and hourly thereafter. It retains seven daily files in `backups/`. Keep protected copies of completed `ledger-YYYY-MM-DD.zip` files off the VPS. A local backup shares the disk with the live database.

For recovery, run `sudo docker compose stop backend` from `/opt/cointracker`, preserve the existing data, extract a trusted backup into a fresh private directory and check that it contains `ledger.mv.db`. Restore the file with ownership `10001:10001` and private read/write permissions before restarting. Verify the organization totals. Never overwrite a running database.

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
