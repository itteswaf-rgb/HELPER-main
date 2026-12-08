# HELPER

HELPER is a community incident reporting and response workflow prototype. This
setup runs it on one computer for local development and demonstrations.

## Requirements

- Node.js 22.13.0 or newer
- npm (included with Node.js)
- Windows, macOS, or Linux

## First-time setup

From this project folder, install the exact dependency versions recorded in the
lockfile:

    npm ci

On Windows PowerShell, use npm.cmd ci if PowerShell blocks npm.ps1.

## Start HELPER

    npm start

The server binds to 127.0.0.1 only. Open:

- Workspace: http://127.0.0.1:8787/workspace.html
- Community board: http://127.0.0.1:8787/

On Windows, Start HELPER.cmd starts the same local server and opens the
workspace in your default browser. Keep its terminal window open while using
HELPER. Stop the server with Ctrl+C.

The first start creates a local SQLite database and secret keys in
.helper-local. Keep that folder private and preserve it between restarts.
Development email and SMS codes are written to
.helper-local/development-mailbox.jsonl; local mode sends no real messages.
The mailbox contains sign-in codes, so treat it as private.

For a guided setup of a local operator, test accounts, recovery, and backups,
see Account Setup.md and START-HERE.txt.

## Optional local settings

PowerShell:

    $env:PORT = '8788'
    $env:HELPER_DEV_DATA = 'C:\HELPER-local-data'
    npm.cmd start

macOS/Linux:

    PORT=8788 HELPER_DEV_DATA="$HOME/helper-local-data" npm start

Use a stable, private data folder. Back up the entire folder, including its
secret keys, only while HELPER is stopped. The backup tool is npm run backup.

## Hosting boundary

This is a local development server, not a public or production deployment. It
accepts connections from the same computer only, uses a development message
mailbox, and does not dispatch incidents to emergency services. Hosted
Cloudflare deployment requires separate configuration and external provider
setup.
