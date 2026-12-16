# How Figma, Linear, Vercel and Supabase price seats, free tiers and free roles

Research for [Research: how Figma, Linear, Vercel and Supabase price seats, free tiers and free roles](https://github.com/Nikhilsharma-lab/Lane/issues/649), on the map [Wayfinder map: Guest and pricing after beta](https://github.com/Nikhilsharma-lab/Lane/issues/648). It feeds [Lane's pricing model after beta](https://github.com/Nikhilsharma-lab/Lane/issues/653). Notion and GitHub are included for contrast.

All pages were read on **2026-12-16**. Prices are USD, before tax. Where a vendor's own page is silent on a point, this file says so rather than filling the gap from third-party write-ups.

This is a description of what the vendors do, not a recommendation for Lane.

## Figma

Sources: [Pricing](https://www.figma.com/pricing/); [Compare and manage seats in Figma](https://help.figma.com/hc/en-us/articles/360039960434); [Set approval settings for new seats](https://help.figma.com/hc/en-us/articles/4414038570007); [Approve or decline seat upgrade requests](https://help.figma.com/hc/en-us/articles/1500003870721); [Starter plan overview](https://help.figma.com/hc/en-us/articles/13838684089751); [Upgrade or downgrade your plan](https://help.figma.com/hc/en-us/articles/360046216313).

- **Billable seat:** one seat per person on a paid plan, and the seat type decides what they can make. Full ($16 Professional, $55 Organization, $90 Enterprise per month), Dev ($12 / $25 / $35), Collab ($3 / $5 / $5). Organization and Enterprise are billed annually; Professional offers monthly or annual (the pricing page doesn't say which billing period the $16 figure is).
- **Free role:** View. "Removing a user or moving them to a free View seat makes their paid seat available for someone else." A viewer can view and comment on files they can access, do basic Dev Mode inspection (measurements, properties, code), and export assets. They can't edit or create.
- **Free tier (Starter):** one team with a single folder holding at most 3 Design/Sites files, 3 FigJam files and 3 Slides files; unlimited drafts; 30 days of version history; no Dev Mode, no team libraries. Collaborators invited to drafts get "can view" only; edit access on drafts needs a paid plan.
- **Seat minimum:** none stated.
- **Free first seat:** none. Every editor on a paid plan holds a paid seat.
- **Free to paid:** a member or guest requests a seat for a product they can't use. Each seat type has an approval setting: _Manually approve_, _Manually approve, unless seat is available_ (the default), or _Auto-approve_ ("If there are no seats available, a new seat will be purchased"). Approvers are team admins/owners (Professional), organization admins (Organization), or billing group admins (Enterprise). Approved seats go on the next invoice. On Professional, a seat added mid-term is a separate monthly subscription prorated from approval; on Organization/Enterprise, new seats are prorated to the end of the annual term and invoiced quarterly. Removing a user doesn't shrink the subscription until renewal.
- **Outgrowing free / downgrade:** cancelling Professional drops the team to Starter at the end of the billing period. A team over the Starter file or folder limits is locked for editing until the extra files are moved to drafts or another team. The help article doesn't say whether locked files stay viewable.

## Linear

Sources: [Pricing](https://linear.app/pricing); [Billing and plans](https://linear.app/docs/billing-and-plans); [Members and roles](https://linear.app/docs/members-roles).

- **Billable seat:** every unsuspended user "in any role on your workspace". A plan covers one workspace. Basic $10, Business $16 per user per month billed yearly; monthly billing costs more (the pricing page shows only the yearly rate). Enterprise is custom and yearly only.
- **Free role:** none. Guests exist only on Business and Enterprise and "are billed as regular members". A Guest sees and acts only in the teams they're added to, with Member powers there, and can't see workspace-wide views, customer requests or initiatives.
- **Free tier:** unlimited members, 2 teams, 250 issues, 10 MB uploads. On Free every user is an Admin.
- **Seat minimum:** none stated.
- **Free first seat:** none.
- **Free to paid:** a workspace admin upgrades in Settings → Administration → Billing, and every unsuspended user becomes billable. No approval step for new users: they're billed automatically. Monthly plans charge added users from the next month; yearly plans charge a prorated amount for the rest of the year. Additions are reconciled monthly with a true-up invoice; suspensions on yearly plans earn a credit against future invoices, not a refund.
- **Outgrowing free / downgrade:** the docs describe the limit only for cancellation: "If you have over 250 issues, you will no longer be able to create new issues." Nothing is deleted. Changes take effect at the end of the billing period, with no mid-term refunds. Linear's docs don't say whether archived issues count toward the 250.

## Vercel

Sources: [Pricing](https://vercel.com/pricing); [Pro plan](https://vercel.com/docs/plans/pro-plan); [Access roles](https://vercel.com/docs/rbac/access-roles); [Hobby plan](https://vercel.com/docs/plans/hobby); [Pro trial](https://vercel.com/docs/plans/pro-plan/trials); [Fair use guidelines](https://vercel.com/docs/limits/fair-use-guidelines); [Terms of service](https://vercel.com/legal/terms).

- **Billable seat:** a "deploying" seat: Owner, Member or Developer, $20 per month each. Pro also charges usage beyond its monthly credit.
- **Free roles:** Pro Viewer, unlimited, free: read-only access to projects, deployments and analytics, plus comments on preview deployments. Viewers can't deploy, configure, see logs, team settings or billing. Billing role: free, one per Pro team, read-only on every project plus billing.
- **Free tier (Hobby):** one Developer seat, no team collaboration, fixed usage caps (for example 1M function invocations, 100 GB fast data transfer, 4 CPU-hours a month) and "cannot purchase additional usage". The Terms limit Hobby to "personal or non-commercial use" without defining commercial.
- **Seat minimum:** none, and the first seat is free in the sense that the $20 platform fee "includes 1 deploying team seat" and $20 of usage credit.
- **Free to paid:** an Owner upgrades in Settings → Billing and picks seats; or a 14-day Pro trial (one per user, up to 10 members, $20 credit, no card needed) that bills on day 15 only if a card was added, otherwise reverts to Hobby. Seats can also appear without an invite: with Auto Approval on, a commit author on a connected private repo is added as a $20 Developer "with no confirmation step". Owners can turn that off to approve each new member.
- **Outgrowing free / downgrade:** a Hobby team over its caps can be paused; in most cases it waits 30 days, and a paused team doesn't resume on its own. Downgrading Pro to Hobby (or a trial lapsing) removes every member except the owner.

## Supabase

Sources: [Pricing](https://supabase.com/pricing); [Billing on Supabase](https://supabase.com/docs/guides/platform/billing-on-supabase); [Billing FAQ](https://supabase.com/docs/guides/platform/billing-faq); [Access control](https://supabase.com/docs/guides/platform/access-control); [Exceeding the egress quota](https://supabase.com/kb/faqs/platform/exceed-egress-quota).

- **Billable seat:** none. Billing is per organization (Pro from $25, Team from $599 a month) plus per-project compute and usage. Team members are unlimited on every plan.
- **Free roles:** everyone is free. Read-only (view organization, billing and project data, run `SELECT` queries; no data changes, no API keys) and project-scoped roles exist only on Team and Enterprise. So the read-only role is a paid-tier feature, not a pricing lever.
- **Free tier:** 2 active projects (counted across every organization where you're Owner or Admin), 500 MB database, 50,000 monthly active users, 5 GB egress, 1 GB storage. Free projects pause after a week of inactivity and can be unpaused.
- **Seat minimum / free first seat:** not applicable.
- **Free to paid:** the organization upgrades in its billing settings; Pro's benefits apply to every project in it. Pro has a spend cap on by default; turning it off allows metered overage.
- **Outgrowing free:** an email and a grace period (length not stated), then restrictions: API requests return 402 and databases can switch to read-only. "Your data is not deleted." Restrictions lift at the next quota reset or immediately on upgrade. A repeat overage gets no fresh grace period. Overdue invoices on a paid plan pause projects and downgrade the organization to Free.

## Notion (contrast)

Sources: [Pricing](https://www.notion.com/pricing); [Who's who in a workspace](https://www.notion.com/help/whos-who-in-a-workspace); [How members impact billing](https://www.notion.com/help/members-and-billing); [Downgrading your plan](https://www.notion.com/help/plan-downgrade).

- **Billable seat:** every member, including restricted members. Plus $10, Business $20 per seat per month on monthly billing (up to 20% off yearly).
- **Free role:** Guest, free, invited page by page. Guests can't get workspace-wide access, join groups, change settings or add members. The loophole is closed by domain: "People who use your company's email address will join as members, not guests, even if you share a single page with them."
- **Free tier:** up to 10 guests; workspaces of two or more people get 1,000 blocks (5,000 for one person), after which people can still read and edit existing blocks but can't add new ones; 7 days of page history; 5 MB uploads.
- **Seat minimum / free first seat:** none stated.
- **Free to paid:** seats sync to member count. Members added mid-term are charged automatically, prorated for the time they've belonged; removals take effect at the next cycle with no credit. Refunds for accidental additions within three days of the invoice.
- **Outgrowing free / downgrade:** at the block limit, the workspace becomes "edit, don't add". On downgrade, guests above 10 are removed.

## GitHub (contrast)

Sources: [Pricing](https://github.com/pricing); [People who consume a license](https://docs.github.com/en/billing/reference/github-license-users); [Inviting users to your organization](https://docs.github.com/en/organizations/managing-membership-in-your-organization/inviting-users-to-join-your-organization); [Impact of plan changes](https://docs.github.com/en/billing/concepts/impact-of-plan-changes); [FAQ about changes to GitHub's plans](https://docs.github.com/en/get-started/learning-about-github/faq-about-changes-to-githubs-plans).

- **Billable seat:** on Team ($4 per user per month), every organization member including owners, every outside collaborator on a private repository, pending outside-collaborator invitations, and dormant users.
- **Free roles:** billing managers. Collaborators on public repositories don't use a seat.
- **Free tier:** unlimited public and private repositories and unlimited collaborators, but private repositories lose protected branches, required reviewers, code owners, Pages and wikis. 2,000 Actions minutes and 500 MB of Packages storage a month.
- **Seat minimum / free first seat:** none stated.
- **Free to paid:** seats are bought in advance: "an unused license must be available before you can invite a new member". Owners or billing managers add seats; adding is prorated with immediate access. Removing seats takes effect next cycle.
- **Outgrowing free / downgrade:** free has no user cap to outgrow; the limit is features. Downgrades take effect at the end of the billing cycle and switch off the paid features above in private repositories.

## Comparison

|              | Billable seat                                         | Free role (what it can do)                                                  | Free tier stops at                                     | Seat minimum | Free first seat                   | New seats                                                                    | Outgrowing free                                 |
| ------------ | ----------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------ | ------------ | --------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------- |
| **Figma**    | Per person, priced by seat type (Full / Dev / Collab) | View: view, comment, inspect, export                                        | 3 files per type in one folder; viewers only on drafts | None         | No                                | Request + approval setting (default: auto only if a seat is spare); prorated | Team locked for editing until files are moved   |
| **Linear**   | Every unsuspended user, any role                      | None (Guest is billed, Business+)                                           | 250 issues, 2 teams                                    | None         | No                                | Automatic; true-up monthly                                                   | Can't create issues; nothing deleted            |
| **Vercel**   | Deploying roles only, $20                             | Pro Viewer (unlimited): read, analytics, comment on previews; Billing (one) | 1 seat, usage caps, non-commercial                     | None         | Yes: platform fee includes 1 seat | Owner adds, or auto-added commit authors (can be switched off)               | Paused; wait 30 days or upgrade                 |
| **Supabase** | None (per organization)                               | Everyone; read-only role is Team+                                           | 2 projects, usage quotas                               | n/a          | n/a                               | n/a                                                                          | Grace period, then 402 / read-only; no deletion |
| **Notion**   | Every member                                          | Guest, page by page, max 10 on Free; same-domain people must be members     | 1,000 blocks for 2+ people                             | None         | No                                | Automatic, prorated                                                          | Read and edit existing, add nothing             |
| **GitHub**   | Members + private-repo outside collaborators, $4      | Billing manager                                                             | Features in private repos, not users                   | None         | No                                | Buy seat before inviting; prorated                                           | Paid features switch off                        |

## Patterns

1. **Pay for makers, free for readers.** Figma (View) and Vercel (Pro Viewer) give unlimited free read-and-comment roles on paid plans; the role can't create the thing the product charges for. Notion's Guest is the same idea scoped to pages.
2. **Every person pays.** Linear and GitHub bill every member, and Linear bills its Guest too. Simple to explain; no free reader role.
3. **Block the free-role loophole by rule.** Notion forces same-domain people to be members; Vercel's free roles can't deploy; Figma's can't edit. None relies on users choosing honestly.
4. **Free tier capped by volume of the core object.** Linear (250 issues), Figma (3 files), Notion (1,000 blocks). At the cap, existing work stays readable and editable (Notion) or creation stops (Linear) or editing locks (Figma). Nobody deletes data.
5. **Free tier capped by team size or use.** Vercel Hobby is one seat and non-commercial; teams must pay to collaborate at all.
6. **No seat pricing.** Supabase charges per organization and usage; members are unlimited. The read-only role is a higher-plan feature, not a way to save money.
7. **First seat bundled into a base fee.** Only Vercel does this: a $20 platform fee includes one deploying seat and usage credit, and every further seat is $20. No vendor studied gives a free seat on a paid plan or sets a seat minimum.
8. **Three ways to add seats:** automatic billing with true-up (Linear, Notion, Vercel's commit authors), request plus admin approval with an auto-approve option (Figma), and buy-before-invite (GitHub). All prorate additions; removals take effect at the next cycle.
9. **Outgrowing free degrades rather than deletes:** stop creating (Linear, Notion), lock editing (Figma), pause after a grace period (Vercel, Supabase).

## Gaps in the primary sources

- Figma doesn't say whether the Professional $16 Full seat is the monthly or annual rate, or whether locked teams stay viewable after a downgrade.
- Linear doesn't publish its monthly per-user rate on the pricing page or say whether archived issues count toward 250.
- Supabase doesn't state the length of its Free grace period.
- Notion's per-plan guest limits above Free weren't legible on the pricing page.
