import type { Metadata } from "next";
import Link from "@/components/link";
import { LaneMark } from "@/components/brand/lane-mark";
import styles from "./privacy.module.css";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "How Lane handles account information, Google sign-in and workspace content.",
};

export default function PrivacyPage() {
  return (
    <main className={styles.page}>
      <Link href="/login" aria-label="Lane sign in">
        <LaneMark />
      </Link>
      <header>
        <h1>Privacy policy</h1>
        <p>Effective 15 December 2026</p>
        <p>How Lane handles your account information and the work you share with your team.</p>
      </header>
      <section>
        <h2>1. Who this policy covers</h2>
        <p>
          This policy describes personal information handled through Lane at app.uselane.app, including account
          creation, Google sign-in, workspaces, Requests and support. Lane is operated by Nikhil Sharma in India.
          “Lane”, “we” and “us” refer to Nikhil Sharma operating Lane. Your use of Lane is also covered by the{" "}
          <Link href="/terms">Terms of service</Link>.
        </p>
        <p>
          For privacy questions or requests, email <a href="mailto:uselaneapp@gmail.com">uselaneapp@gmail.com</a>. If
          you use Lane through a team, your workspace administrator also manages membership and the work shared within
          that workspace.
        </p>
      </section>
      <section>
        <h2>2. Information we handle</h2>
        <ul>
          <li>
            <strong>Account and profile:</strong> your name, email address, account identifier, sign-in method and
            chosen PM, Designer or Developer role. Lane itself handles sign-in, sessions, workspace membership and
            invitations.
          </li>
          <li>
            <strong>Google sign-in:</strong> when you choose Google, we receive basic identity information, including
            your Google account identifier, name and email address. Lane requests only identity, email and profile
            access. It does not request access to Gmail messages, Google Drive files, contacts or calendars, and does
            not receive your Google password. Lane stores the sign-in tokens Google returns, which can contain basic
            profile details. Account deletion removes them.
          </li>
          <li>
            <strong>Workspace content:</strong> workspace and Project details, Requests, descriptions, impact
            information, links, comments, files, filenames and records of actions such as creating, assigning or
            completing a Request.
          </li>
          <li>
            <strong>Technical information:</strong> session and security information, browser information, request
            paths, IP addresses processed by Lane’s sign-in or by hosting and security services, error reports and
            identifiers used to limit repeated AI requests.
          </li>
          <li>
            <strong>Support:</strong> information you include when contacting us.
          </li>
          <li>
            <strong>Bug reports:</strong> what you write and any screenshots you add when you use Report a bug, with the
            page you were on, your workspace’s name, your name and email address, your browser and the version of Lane
            you were using.
          </li>
        </ul>
        <p>
          Only include information you are entitled to share. Avoid putting passwords, credentials or unnecessary
          sensitive personal information in Requests, comments or attachments.
        </p>
      </section>
      <section>
        <h2>3. Why we use this information</h2>
        <p>
          We use account information to sign you in, maintain your profile, identify your contributions and apply
          workspace access rules. We use workspace content to provide Requests, collaboration, file access and the other
          features you choose to use. Technical information helps operate the service, investigate errors and prevent
          misuse. Support information lets us answer questions and handle privacy requests.
        </p>
        <p>
          Your PM, Designer or Developer profile label does not grant different access. Access depends on workspace
          membership and supported permissions.
        </p>
        <div>
          <p>
            We do not sell personal information, use it for targeted advertising or use Google sign-in data to train
            general-purpose AI models.
          </p>
        </div>
      </section>
      <section>
        <h2>4. The Request AI check</h2>
        <p>
          When you run the Request AI check, Lane sends the Request title and description to Anthropic’s API to classify
          the request and suggest problem framing. Any personal or confidential information written into those two
          fields is included. The response is returned to Lane for you to review, and saved Request content may include
          the framing you confirm.
        </p>
        <p>
          That AI call does not separately send attachments, comments, structured impact fields or your Google profile.
          Information copied into the title or description is still part of the submitted text. Anthropic processes API
          data under its applicable service terms and retention rules; see its{" "}
          <a href="https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data">
            API retention information
          </a>
          . Lane does not promise zero retention by Anthropic.
        </p>
      </section>
      <section>
        <h2>5. Who can access information</h2>
        <p>
          Requests and their attached files are shared with authorized people in the relevant workspace. A private
          attachment is not publicly listed, but authorized workspace users can open or download it. Workspace
          administrators manage memberships and invitations. Removing someone’s membership does not remove copies they
          have already downloaded.
        </p>
        <p>
          Bug reports go to Lane’s operator, not to your workspace. Lane files each one as an issue in a private GitHub
          repository that only Lane’s operator can read, and keeps screenshots in Lane’s private file storage. Lane’s
          operator uses AI coding tools to work on reported problems.
        </p>
        <p>Lane uses service providers to deliver the application:</p>
        <ul>
          <li>
            <strong>Supabase:</strong> application database, including accounts, sessions, memberships and invitations,
            and private file storage.
          </li>
          <li>
            <strong>Vercel:</strong> application hosting and operational request handling. Vercel also collects
            anonymous page-performance metrics through Speed Insights: loading, responsiveness and layout-stability
            timings and the page element involved, with the page path (without its query string, though a path can
            include a Request identifier), browser, device type, operating system, network speed and country, not linked
            to an individual visitor or IP address.
          </li>
          <li>
            <strong>Resend:</strong> email delivery. It receives the recipient’s email address and the email’s contents,
            such as a sign-in code or a workspace invitation.
          </li>
          <li>
            <strong>Cloudflare Turnstile:</strong> the check for automated sign-ups and code requests. It processes your
            IP address and browser information when you create an account, ask for an emailed code or reset your
            password.
          </li>
          <li>
            <strong>Google sign-in:</strong> confirms who you are when you choose Continue with Google. Google processes
            your sign-in under its own privacy terms.
          </li>
          <li>
            <strong>Have I Been Pwned:</strong> checks whether a new password appears in a known data breach. It
            receives only a 5-character prefix of the password’s hash.
          </li>
          <li>
            <strong>Upstash:</strong> account-identifier-based rate limiting for AI checks and bug reports.
          </li>
          <li>
            <strong>Anthropic:</strong> the title and description submitted to the Request AI check.
          </li>
          <li>
            <strong>GitHub:</strong> stores bug reports as issues in a private repository.
          </li>
          <li>
            <strong>GlitchTip, when enabled:</strong> error reports. Lane’s reporting configuration excludes request
            bodies, authentication cookies, account user blocks and AI inputs/outputs, and disables session replay and
            performance tracing. Error messages and URL paths can still contain contextual information.
          </li>
        </ul>
        <p>
          Authorized Lane operators may need access to investigate support requests, maintain the service or respond to
          security incidents. We may disclose information when legally required, subject to applicable law.
        </p>
      </section>
      <section>
        <h2>6. Cookies and browser storage</h2>
        <p>
          Authentication uses cookies and related browser storage to keep sessions working. Lane stores preferences such
          as your selected theme in your browser. Intake uses tab session storage to recover unfinished text and upload
          metadata; this recovery record does not preserve local file contents after a reload. Files already uploaded
          may remain on the server until saved or cleaned up.
        </p>
        <p>
          You can clear browser storage through your browser settings. Doing so may sign you out, reset preferences or
          remove an unsaved local draft; it does not delete server-side accounts, Requests or uploaded files.
        </p>
      </section>
      <section>
        <h2>7. Retention and deletion</h2>
        <p>
          Account information is kept to maintain your account, and workspace content is kept to support the workspace
          that uses it. Disconnecting Google or revoking access through your Google account does not automatically
          delete your Lane account or shared content. Email us to request deletion.
        </p>
        <div>
          <p>
            We acknowledge privacy requests within 3 working days and aim to complete verified deletion requests within
            30 days. If additional time or information is needed, we explain why and follow applicable legal deadlines.
          </p>
          <p>
            Account deletion removes your sign-in methods, sessions, workspace memberships and pending invitations, and
            removes your name and email address from Lane’s profile record. Shared Requests, comments, Projects and
            files may remain with the workspace under a former-member attribution. Personal information inside that
            content is reviewed separately; changing attribution alone does not anonymize the content. Where deletion
            rights require removal, we address that information as part of the request.
          </p>
          <p>
            Authorized workspace administrators may request deletion of a whole workspace and its files. Members’
            separate accounts are not automatically deleted. Backup copies may persist for up to 28 days after live-data
            deletion, are restricted to recovery use, and are expired under the backup schedule. If restored, completed
            deletion requests are reapplied. Limited records may be retained where legally required, with the reason and
            applicable period explained to the requester.
          </p>
        </div>
        <p>
          Bug reports and their screenshots are deleted within 90 days of the reported problem being closed. Account
          deletion also deletes your bug reports and their screenshots.
        </p>
        <p>Service-provider logs and API processing records follow the applicable provider retention arrangements.</p>
      </section>
      <section>
        <h2>8. Your choices and requests</h2>
        <p>
          You can change supported profile details in Settings and manage connected accounts through the account
          controls. You can revoke Lane’s Google connection through your Google account’s third-party connections
          settings.
        </p>
        <p>
          Email <a href="mailto:uselaneapp@gmail.com">uselaneapp@gmail.com</a> to request access to or a copy of your
          information, correction, account deletion, or help with a privacy concern. Depending on applicable law, you
          may also have rights to restrict or object to processing, withdraw consent, or complain to a relevant
          regulator. We may need to verify your identity and, for workspace-wide requests, your authority. Please do not
          email your password.
        </p>
      </section>
      <section>
        <h2>9. Security and processing locations</h2>
        <p>
          Lane uses HTTPS, authenticated workspace access controls and private attachment storage. No service can
          guarantee absolute security. Lane and its service providers may process information in countries other than
          your own. We handle international processing subject to applicable data-protection requirements.
        </p>
      </section>
      <section>
        <h2>10. Age and changes to this policy</h2>
        <div>
          <p>
            Lane is intended for people aged 18 or older using it for work. If you believe a child has provided personal
            information, contact us so we can investigate and take appropriate action.
          </p>
        </div>
        <p>
          When this policy changes, we update its effective date. We will communicate material changes to how personal
          information is handled and seek consent where required.
        </p>
      </section>

      <footer>
        <Link href="/login">Back to sign in</Link>
      </footer>
    </main>
  );
}
