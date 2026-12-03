# HELPER account guide for Windows

**Already have a super admin account and forgot the password?** Start HELPER, open **Workspace → Reset password**, choose Email or SMS, and enter the address or phone registered to that account. Read the latest **reset** code for that recipient in the local development mailbox, then set a new password. This works for an active super admin as well as other active accounts. The original password is stored as a hash. Creating a local operator a second time does not reset the first one.

## 1. Open the right copy of HELPER

1. Open the extracted folder `D:\HELPER-update` in File Explorer. Double-click **Start HELPER.cmd**. Keep its window open while using the site. The launcher uses Node.js and the dependencies already in the project.
2. Open the [workspace sign-in page](http://127.0.0.1:8787/workspace.html#signin). The [community board](http://127.0.0.1:8787/) is the public entry point. Press Ctrl+C in the server window when finished.
3. Look at the startup message **“OTP messages go to …”**. That path identifies the mailbox for the running instance. The normal launcher uses port 8787. If you are deliberately using the earlier preview on port 8788, use its workspace URL and mailbox throughout. Each data folder has its own accounts.
4. The default mailbox is `D:\HELPER-update\.helper-local\development-mailbox.jsonl`. To open it in PowerShell, use the command below. If the startup message shows a different path, open that exact file instead.

```powershell
notepad.exe 'D:\HELPER-update\.helper-local\development-mailbox.jsonl'
```

In local development, both email and SMS are delivered to this private file. It appears after the first delivery. Reopen the file after requesting a code, then read the newest matching **recipient**, **purpose** and **channel**. Enter just the six digits in the browser, including a leading zero. Keep the mailbox private because it can grant access to local accounts.

## 2. Sign in or recover an existing account

1. Choose **Sign in**, enter your registered email or phone and your password, then select **Continue**. Select **Remember this device** only on your own PC.
2. At **Verify your sign-in**, enter the latest login code. Email and SMS users read the local mailbox. Authenticator users read the current code in their authenticator app.
3. Select **Sign in** to open **Overview**. If you previously enrolled a passkey, you can choose **Sign in with a passkey** on the initial screen and follow your device prompt.
4. To recover access, use [Reset password](http://127.0.0.1:8787/workspace.html#forgot). Select the channel that matches the identifier you enter, request the code, then enter it with a new password of 10–160 characters. A successful reset revokes existing sessions. Sign in again and complete your configured second factor.

The example address `operator@example.test` works only if that was the address used to create your operator. If you forgot the address, try the registered phone number or your browser's saved login for the workspace. Password reset requires an active account. Users who are still pending should complete registration and review first.

## 3. Create the first super admin on a new local installation

Use this once when the installation needs its first operator. There is no preset super admin password. Keep the email, phone and password you choose in your password manager.

Open PowerShell. Confirm the server's data folder in section 1. The commands below assume the default data folder. If the server uses a custom folder, set `HELPER_DEV_DATA` to that folder instead. Enter an unused email and a phone number in international format, such as `+880…`. Use fictional contact details on a test installation.

```powershell
Set-Location -LiteralPath 'D:\HELPER-update'
$env:HELPER_DEV_DATA = 'D:\HELPER-update\.helper-local'
$env:HELPER_ADMIN_EMAIL = (Read-Host 'Email for your new super admin').Trim()
$env:HELPER_ADMIN_PHONE = (Read-Host 'Phone including country code').Trim()
$secret = Read-Host 'Choose a password of 10 to 160 characters' -AsSecureString
try {
    $env:HELPER_ADMIN_PASSWORD = [PSCredential]::new('operator', $secret).GetNetworkCredential().Password
    npm.cmd run admin:local
} finally {
    Remove-Item Env:HELPER_ADMIN_PASSWORD -ErrorAction SilentlyContinue
    $secret.Dispose()
}
```

Wait for **Local operator created.** Then follow section 2 using the email or phone you just entered. This operator starts active. If you see a duplicate email or phone error, recover the existing account before attempting to create another one.

## 4. Register a citizen or workplace account

Use a private browser window for the applicant so you can keep the operator signed in separately. Each account needs a unique email and phone.

| Account you need | What to select and enter |
|---|---|
| Citizen | Choose **Create an account → Citizen**. Enter your full name, email, phone, password, identity document type (NID, Passport or Birth certificate) and document number. Use fictional identity details for a local walkthrough. |
| Workplace / agency | Choose **Create an account → Authority**. Enter your full name, email, phone, password, department, official designation, office or agency, and employee/work ID. Approved authority applicants start as responders. |

1. Select **Register**. At **Verify your contacts**, enter the email verification code under **Email verification code** and select **Verify**. Do the same with the separate SMS code.
2. If one code expires, use **Resend verification**, choose the affected channel, and enter its email address or phone number. Use the newest matching code. Email/SMS codes expire after 15 minutes.
3. In the operator window, open **Agency controls → Account review**. Expand the applicant's name and confirm the email, phone, role, department and verification state. Review the identity according to your local process. For a walkthrough, review the fictional test record.
4. Select **approve** under **Action**, enter a meaningful **Review reason**, then select **Apply action**. Activation requires verified email, verified phone and approved identity. Local manual approval does not establish government verification.
5. Return to the applicant's window and sign in. Citizens can use **Report incident**, **My reports** and their case messages. Authority personnel also get **Authority desk**. An empty responder desk can simply mean no case has been assigned yet.

## 5. Choose the right staff role

| Role | Where to work and what the default role allows |
|---|---|
| Citizen | Use the workspace to submit incidents, save private receipts, follow your cases, exchange case messages and manage contacts or notification preferences. |
| Responder | Open **Authority desk** to work assigned cases. Open an assignment to see available messages and status actions. |
| Supervisor | Review the department case queue, dispatch assignments, verify cases, send announcements and view analytics. |
| Agency admin | Has the department operations above plus personnel review and management within the permitted scope. |
| System admin | Manages operations across departments, personnel, platform configuration and audit access. |
| Super admin | Has system administration access plus authority to reassign eligible staff roles and manage role permissions. |

**Promote an approved staff member.** Sign in as super admin. Go to **Agency controls → Account review**, expand the other person's record, choose **role** under **Action**, select **Role for reassignment**, enter a review reason and select **Apply action**. The staff member must sign in again. Non-citizen assignments require a verified identity and department, so start with **Authority registration** for workplace staff. The reassignment menu offers citizen, responder, supervisor, agency admin and system admin. The local operator command creates super admins. Available staff actions depend on the server's permission settings.

## 6. Common tasks after sign-in

- **Track a case.** Save the private receipt after submitting. For a workspace case, use **Track a private case receipt** on the sign-in page. For an original community board report, use **My reports** on the board. Use the tracking screen belonging to the form that issued the receipt.
- **Message about your case.** Open the case from **My reports** or your assigned staff queue. Enter the message in that case's conversation. For a tip about an active public board notice, open that notice and choose its private tip option.
- **Change security settings.** Open **Settings → Profile and security**. Sensitive changes require your current password. If you change your registered email or phone, the account returns to pending and the changed channel needs verification. Use **Resend verification** from the sign-in screen. Review active sessions in Settings and revoke devices you no longer use.
- **Use the public Review desk.** Open **Review desk** in the community board footer. Its key is in `review.key` in the running server's data folder. The workspace super admin signs in with their own email/phone, password and verification factor.

## 7. Troubleshooting

| What you see | What to do |
|---|---|
| No message in your email inbox or on your phone | Open the local development mailbox named in the server window. Match recipient and purpose. Authenticator codes come from the authenticator app. |
| “Code expired or invalid” | Request a fresh code for that exact step. A reset code, signup code and login code serve different purposes. |
| “Invalid credentials” or the account seems missing | Check the saved email/phone, workspace port and data folder. For an existing active account, use **Reset password**. |
| Account locked | Five failed password attempts can trigger a 15-minute lock. Stop guessing. Wait, or use the active account's password-reset flow. |
| Contact verified but sign-in still blocked | In **Account review**, check both contact flags, identity and account status. A suspended or inactive account needs an authorized staff review. |
| “Agency controls” missing | Check which account is signed in. Responders use **Authority desk**. Management tools depend on role and permissions. |
| “Cannot find module” when starting | Launch from the fully extracted project folder with its existing dependencies. Opening the launcher inside a ZIP can leave files unavailable. |

For a private backup of local accounts, reports and evidence, stop HELPER and copy the entire active data folder, including its key files, to a private backup location. Keep that folder out of source-code ZIPs you share. Local HELPER reports and test dispatches do not reach emergency services.
