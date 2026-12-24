# Study Forge — Private Linux VPS + GitHub Auto-Sync Architecture

## Does GitHub Need to Be Public?
**No — keeping your GitHub repository PRIVATE is strictly better and works seamlessly.**
- **Why you might have thought Public was needed:** GitHub's *free GitHub Pages* plan requires a public repository.
- **When you host on your own Linux VPS:** Your VPS pulls directly from your **private** GitHub repo over SSH using a **read-only Deploy Key** (`desktop/vps/install-vps.sh` generates this key automatically). Every time you commit & push from your MacBook or Windows PC, `studyforge-sync.timer` pulls the update every 5 minutes and updates `/var/www/studyforge` + restarts `studyforge-relay.service` only if needed.

---

## Architecture on the VPS
```text
Your iPad / iPhone / MacBook (Tailscale VPN)
   └── HTTPS (Tailscale Serve -> Caddy :8080)
         ├── /           ──▶ Static PWA (/var/www/studyforge)
         ├── /sf-cloud   ──▶ Node.js local cloud (127.0.0.1:8766, Drive sync, kill switch, job relay)
         └── /ibkr/*     ──▶ Node.js Relay (127.0.0.1:8787, HMAC + Kill Switch)
                                   └──▶ IBKR Client Portal Gateway (127.0.0.1:5000)
```

---

## Files Included
- `install-vps.sh`: Installs `git`, `nodejs`, `caddy`, `ufw`, generates a read-only GitHub SSH Deploy Key, clones your private/public repo into `/opt/studyforge`, generates a random 64-char hex `RELAY_HMAC_SECRET`, and enables `systemd` services.
- `update-from-git.sh`: Pulls `main` cleanly and copies `index.html`, `oauth-callback.html`, `oauth-callback.js`, `js/`, `styles/`, `icons/`, `models/`, `manifest.webmanifest`, and `sw.js` to `/var/www/studyforge`. `studyforge-serve-watch.path` restarts the cloud server when `sf-serve.mjs` or `sf-cloud.mjs` change.
- `Caddyfile`: Serves static files (including `model/gltf-binary` `.glb` organs), reverse-proxies `/ibkr/*` to `127.0.0.1:8787`, and reverse-proxies `/sf-cloud` and `/job-proxy` to `127.0.0.1:8766`.
- `studyforge-serve.service`: Runs `desktop/sf-serve.mjs` for Drive-folder sync, overnight brief storage, remote kill-switch status, and Job Bank relay.
- `cloud.env.example`: Drive and kill-switch secret names copied to `/etc/studyforge/cloud.env`. Values are never committed.
- `studyforge-relay.service`: Hardened `systemd` unit (`ProtectSystem=strict`, `NoNewPrivileges=true`) running `desktop/ibkr-relay-template.mjs` with persisted nonces, monotonic sequence tracking, and ±45s skew window.
- `studyforge-sync.service` & `studyforge-sync.timer`: Auto-pulls updates from your private/public GitHub repo every 5 minutes (`NoNewPrivileges=true`, `InaccessiblePaths=/etc/studyforge /var/lib/studyforge /var/log/studyforge`, zero `sudo` usage).
- `studyforge-relay-watch.path` & `studyforge-relay-watch.service`: Root-owned systemd path watcher that restarts `studyforge-relay.service` when `desktop/ibkr-relay-template.mjs` changes, eliminating `/etc/sudoers.d/studyforge-relay`.
- `studyforge-serve-watch.path` & `studyforge-serve-watch.service`: Root-owned systemd path watcher that restarts `studyforge-serve.service` when `desktop/sf-serve.mjs` or `desktop/sf-cloud.mjs` changes.
- `relay.env.example`: Secret template copied to `/etc/studyforge/relay.env` (`chmod 640`, never committed to Git). Includes `MAX_ORDER_CAD`, rolling 24h `MAX_DAILY_CAD`, persistent `RELAY_STATE_FILE` (`/var/lib/studyforge/relay-state.json`), and redaction-safe JSONL `RELAY_AUDIT_LOG` (`/var/log/studyforge/ibkr-audit.jsonl`, enforced outside `/var/www`).

---

## Emergency Kill Switch Commands (VPS Side)
- **Instant VPS Halt (over SSH from phone/laptop):**
  ```bash
  sudo touch /etc/studyforge/HOST_KILL_SWITCH
  ```
- **Resume only after verifying security:**
  ```bash
  sudo rm /etc/studyforge/HOST_KILL_SWITCH
  ```
