# Zamwell Login — Setup Guide

A responsive, premium 3D login frontend for GitHub Pages, with a Google Apps Script backend and Google Sheets account table.

## Project files

- `index.html` — login interface, Three.js visual, validation and redirect.
- `Code.gs` — server-side credential verification and account utilities.

## 1. Publish the frontend

The repository is `zamwellproject/Login`. In GitHub:

1. Open **Settings → Pages**.
2. Under **Build and deployment**, choose **Deploy from a branch**.
3. Select branch **main** and folder **/(root)**, then Save.
4. Your site will be published at `https://zamwellproject.github.io/Login/`.

## 2. Prepare the Google Spreadsheet

1. Create a new Google Spreadsheet. Name it, for example, **Zamwell Accounts**.
2. Copy its ID from the URL: `https://docs.google.com/spreadsheets/d/SPREADSHEET_ID/edit`.
3. Open **Extensions → Apps Script**.
4. Replace the editor's `Code.gs` with the contents of this repository's `Code.gs`.
5. In `CONFIG`, replace `PASTE_SPREADSHEET_ID_HERE` with the spreadsheet ID. Keep the ID private.
6. Save. Select and run `setupSheet` once. Approve the requested Google permissions.
7. Run `addUserFromPrompt` to create an account. Repeat for each user.

The `Users` sheet uses these columns:

| username | salt | password_hash | active |
|---|---|---|---|
| created by setup | generated | salted SHA-256 | TRUE/FALSE |

Do not type passwords directly into the spreadsheet. The helper stores a salted hash, not the original password. Keep the spreadsheet private and restrict editor access to trusted administrators.

**Password policy:** the account helper requires at least 10 characters. Usernames are 3–80 characters and may contain lowercase letters, numbers, dot, underscore, and hyphen. Set the account's `active` cell to FALSE to disable it.

## 3. Deploy the authentication API

1. In Apps Script select **Deploy → New deployment**.
2. Select type **Web app**.
3. Set **Execute as: Me**.
4. Set **Who has access: Anyone** so visitors can submit login requests.
5. Deploy and authorize if prompted.
6. Copy the Web app URL ending in `/exec`. Do not use the editor URL or a `/dev` URL.

The web app must be deployed as the spreadsheet owner because it reads the private account sheet on the owner's behalf. Anyone can reach the login endpoint, but the endpoint returns only a generic authentication result and never exposes sheet rows.

## 4. Connect the frontend to the API

1. Open `index.html` in GitHub and choose Edit.
2. Find the configuration near the top of the module script:

   `API_URL: "PASTE_YOUR_GOOGLE_APPS_SCRIPT_WEB_APP_URL_HERE"`

3. Replace the placeholder with the deployed `/exec` URL, keeping the quotation marks.
4. Commit the change to `main`.
5. Open the GitHub Pages URL and test using an account created in step 2.

After changing Apps Script code, create a **new version** of the web app deployment (Deploy → Manage deployments → Edit → New version) so the live API uses the updated code.

## 5. Test checklist

- Correct username and password: success message, then redirect to Diniyah.
- Incorrect credentials: generic error; no username enumeration.
- Empty fields: inline validation.
- Five failed attempts: temporary rate limit for that username.
- Inactive account: rejected.
- Mobile Safari and iPad Safari: layout and form controls remain usable.
- WebGL disabled or unavailable: login still works without the 3D visual.
- Reduced Motion enabled: 3D animation is minimized.

## Security and product limitations

- Passwords are never stored in plaintext. The sheet stores a random per-user salt and SHA-256 hash. For a high-security production deployment, prefer a managed identity provider (for example Firebase Authentication) with a modern password-hashing algorithm such as scrypt/Argon2 rather than a spreadsheet-backed password system.
- The API rate limit is a basic per-username control, not enterprise-grade bot protection. Add stronger abuse protection before broad public use.
- The returned session token is cached by Apps Script for six hours. The current login page uses it only as a temporary browser session marker; the Diniyah site does **not** validate it yet.
- A redirect is not an access-control boundary. Anyone who knows the public Diniyah URL can still open it directly. To protect Diniyah content, implement session validation in Diniyah itself or use a proper identity-aware hosting layer.
- Google Apps Script web apps may redirect ContentService responses. Browser cross-origin behavior can vary. Test the deployed endpoint from the actual GitHub Pages origin on Safari. If Safari reports a CORS/network error, do not disable browser security; move the API to a CORS-configured backend such as Cloudflare Workers or Firebase Functions.
- Do not publish the spreadsheet ID, API secrets, service-account keys, or private account exports in this repository.

## iPad workflow

All setup and editing steps can be done in Safari on iPad using GitHub's web editor and Google Sheets/Apps Script web interfaces. For easier code editing, use the GitHub file editor in landscape orientation. After each commit, allow GitHub Pages a short time to redeploy, then refresh the site.

## Design notes

The visual is intentionally restrained: deep navy surfaces, cool blue lighting, a metallic icosahedron, subtle orbital rings, responsive glass panel, and motion reduction support. Three.js is loaded from jsDelivr; if the CDN or WebGL is unavailable, the login form remains functional.
