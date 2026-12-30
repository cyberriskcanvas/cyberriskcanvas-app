# CyberRisk Canvas guide

[Project overview and quick start](../README.md) · [Contributing and local development](../CONTRIBUTING.md)

## Product security workflow

The dashboard's **Portfolio** section summarises the visible products. Use the team filter to narrow the figures and the product list. Working diagrams contribute open critical risks, overdue measures, verification and acceptances expiring within 30 days. The SBOM figure counts products with an SBOM in their working version. The CRA document figure checks Annex II and the declaration of conformity for open points.

Expand **Daily portfolio history** to see recorded days in the last 30 days. The server captures the first available state of each working product once per UTC day. The current team filter determines the products in the comparison. A partially recorded day shows the coverage count.

Expand **Portfolio breakdown** to group the team selection by latest release, remaining support time or product family. Products with the same latest release name share a row. The support view separates ended support, support ending within 180 days, longer support and products with no recorded end date. Set the optional family name in **Edit product data** on the product roadmap. Family names are matched without regard to capitalization, and products without a family have their own row. Security figures come from the current working versions.

1. **Model the product.** Draw architecture components, data flows, and zones and conduits. Use STRIDE for threat analysis and risk assessment (TARA). The editor includes the BSI TR-03183-1 asset catalog and the BSI Annex D likelihood calculator.
2. **Plan risk treatment.** Record the initial risk, planned target risk, and assessed residual risk. Assign owners and track acceptance dates and reviews. In the diagram’s risk table, use **Group by** to organise filtered risks by component, risk rating, status or owner. Sorting applies within each group. Saved browser views retain the grouping, and CSV lists the matching risks in the displayed order. In the risk editor, link uploaded files to a residual assessment or risk acceptance. In **Reports & exports → Risks → Evidence for risk decisions**, choose a release to retrieve its recorded evidence.
3. **Link requirements to evidence.** Connect product security requirements to measures and security tests. A measure needs at least one linked test to be verified. Mark the measure implemented and pass every linked test to complete verification. In **Reports & exports → Risks**, switch traceability coverage and gaps between the current diagram and the entire product. The coverage summary shows how many entries meet each check. **How coverage is counted** explains what makes a chain complete. Use the measure worklist for assignments, verification details, and evidence downloads.
4. **Triage vulnerabilities.** Import a CycloneDX or SPDX SBOM in **Operations**. Link package versions to the architecture to see their deployment locations. Review OSV findings alongside severity, EPSS, CISA KEV and VEX status.
5. **Freeze a release.** Save the architecture and associated SBOM under an immutable version and continue in a new working version. Compare versions and download the released measure appendix or evidence bundle. New releases retain linked CI results and referenced evidence files.

In **Reports & exports → Measures**, switch between **List** and **Kanban**. Both views use the same search, filters and version selection. In the working version, use a card’s **Move to…** menu to update its status or open **Actions** to edit the plan. Status changes appear in the planning history. Release boards are read-only.

Use **Component library** in the Canvas sidebar to reuse hardware and software across products in the same team. Projects without a team share a personal library for their owner. Select a Canvas component and open **Publish selected component** to create an entry or publish a new version of an existing one. To reuse it, choose an entry and version and select **Insert component**. The copy shows the library version in its detail panel. It starts with reusable assets, draft threats, open measures, and untested security test definitions. The product keeps its own risk assessments, assignments, and test evidence.

Expand **Usages in working versions** to find products and diagrams using the selected entry. Open a copy from the list, reopen the library and choose **Update selected copy** to compare it with a newer version. **Add new entries** imports newly available assets, threats, measures, tests and links within that group. The detail panel shows the original version and the versions used for additions and selected changes.

Under **Changes you can apply**, select existing entries and compare their fields. The update offers fields that still match their earlier library values and keeps the entry IDs used by the product. Review removed entries and changed relationships manually. Definitions for CI-linked tests require manual review. Changes can flag linked risks, measures and tests in the component detail panel. Affected manual tests need a new result before you can confirm their review. Product decisions and evidence remain available for that review.

On a hardware or software component, expand **Manufacturer and lifecycle** in **Overview** to record the manufacturer, the dates the supplier publishes for support end and end of life, and a source link. Save the details and publish a library version. The library shows the values for the selected version before insertion and flags milestones that have passed. Existing copies can adopt individual lifecycle fields in the version comparison. Configure the product's own CRA support period in the product information.

A version includes active product requirements linked to the published component through its risks, measures or security tests. After inserting the component, expand **Library requirements** in **Overview** and select the templates to add to the product register. Each new requirement starts open and unassigned with the available copied tests linked for verification. Copies from the same library version share a requirement within the product, and the register shows its source. Use the register to maintain product decisions, risk links and evidence.

On a component copy, **Library requirements** also checks previously imported requirements against the latest library version. Review the existing and new text, then select which requirements to update. The update applies text fields that still match their library baseline or already match the new text. Local conflicts, removed templates and changed test links or test definitions are listed for manual review. A text update affects every component that shares the same product requirement.

A version also records linked packages with versioned package URLs from the source SBOM. On a library copy, expand **Library SBOM references** in **Overview**. Choose the original or a newer library version, then select packages whose exact identities exist in the product's working SBOM. The confirmed links appear in **Operations** with the component as their deployment location. You can reopen this section after importing an SBOM to check for additional matches.

**My measures** on the product dashboard highlights your implementation deadlines up to seven days ahead, on the due date and after it passes. In a product's working version, **Escalations** shows open or in-progress measures at least seven calendar days overdue and due measures without an assignee. Use the filtered list or board to assign, reschedule or implement them. Measures awaiting verification stay under **To verify**.

### Compliance and reporting

| Scope | Product support |
| --- | --- |
| EU CRA Annex I | Risk assessment, essential requirement mappings, and vulnerability-handling records |
| EU CRA Art. 13 | SBOM import, inventory, and vulnerability triage |
| EU CRA Art. 14 | Reporting tracker, deadline reminders, and advisory drafting |
| EU CRA Annex VII / Module H | Technical documentation, Statement of Applicability, and versioned evidence |
| IEC 62443 | Zones and conduits, security levels, and control mapping |
| NIS-2 Arts. 21 and 23 | Risk-assessment and incident-reporting records |

In **Reports & exports → Overview**, compare the original, planned target and residual risk heatmaps for the current diagram. Each uses the same likelihood and impact scale and shows its own rating coverage. Select a cell to see the risks in it and open the relevant assessment.

Reports include PDF, CSV and OSCAL exports. The organisation settings contain the publisher profile, SDL checklist, and security.txt and coordinated vulnerability disclosure policy builder.

In the CSAF workspace, open **Reporting → PSIRT cases** to record incoming reports, assign a product team member and set a follow-up date. Add escalations, decisions on CRA reporting, reporter and customer updates, or advisory publication references to the case history. Record a closing report and lessons learned to close the case and download an internal text report. Reopen it with a reason if new information arrives. Submit required notifications in the existing CRA workflow and publish advisories through your established CSAF channel.

Use **Review residual risk** in the risk table to request a second-person review of a saved assessment. A product team lead who is neither the requester, the named owner nor the recorded assessor can approve or request changes with a comment. Changes to the assessment or its linked evidence obsolete the approval. Under **Reports & exports → Risks → Evidence for risk decisions**, choose a release to see its recorded reviews.

Open **History** on a risk to compare its original, target and residual ratings before and after each recorded change. The diagram-wide **Risk assessment history** in **Reports & exports → Risks** also covers removed risks. Each entry shows the editor, time and working version. The history starts when this feature is enabled, and new entries appear after the diagram is saved.

For IEC 62443 products, open a connection that crosses a zone boundary and expand **IEC 62443 · Conduit assessment**. Select a target Security Level and link an endpoint test or document why a requirement does not apply. Under **Reports & exports → Compliance**, the Conduits section shows the coverage of the included IEC 62443-3-3 catalogue and flags assessments for review after changes to the connection.

Expand **IEC 62443 · Security levels by FR** to document an SL-T and an assessed SL-A separately for each zone or conduit and Foundational Requirement. An SL-A entry requires an evidence URL and rationale. These are expert assessments recorded alongside the catalogue checks. Updates to the relevant architecture or tests flag the saved level for review. Select a released product version to see the assessment and its review status at release.

## Self-hosting

Start with the [Docker Compose quick start](../README.md#quick-start). [`.env.example`](../.env.example) lists configuration values. The [Compose file](../docker-compose.yml) shows which ones are passed into the app container.

| Setting | Purpose |
| --- | --- |
| `POSTGRES_PASSWORD` | PostgreSQL password used by the app and database |
| `NEXTAUTH_SECRET` | Session secret generated with `openssl rand -base64 32` |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Account created on the first start |
| `APP_URL` | Public origin used for authentication callbacks |
| `PORT` | Port exposed by Compose, normally `3000` |
| `CRC_IMAGE` | App image or version tag to deploy |
| `CVE_SCAN_INTERVAL_HOURS` | Time between built-in SBOM rescans. The default is 24 hours and `0` disables the job. |

Use the [container image](https://github.com/cyberriskcanvas/cyberriskcanvas-app/pkgs/container/cyberriskcanvas-app) to deploy or upgrade. Back up PostgreSQL and the document and evidence volumes before changing the image tag. Pull and restart using the same volumes.

### Vulnerability monitoring

The built-in job rescans SBOMs for working versions and releases in their support period. Rescans preserve existing VEX status and justification. Review teams and admins can review cross-product findings at `/security`.

Vulnerability matching uses OSV by default. You can point the connected integration at a compatible mirror or run matching against a local catalogue. The [data flow and deployment guide](data-flows.md) lists the destinations and data sent by each integration.

### AI suggestions

For a self-hosted model such as Ollama, set the server variables `CRC_AI_PROVIDER=openai-compatible`, `CRC_AI_BASE_URL=http://ollama:11434/v1` and `CRC_AI_MODEL` to an installed model name. The endpoint must be reachable from the Canvas app container and implement OpenAI-compatible Chat Completions. Set `CRC_AI_API_KEY` only if the endpoint uses bearer authentication. Restart Canvas after changing the configuration. Deployments already using Anthropic can keep `ANTHROPIC_API_KEY` and can optionally set `CRC_AI_MODEL`. Use `CRC_AI_PROVIDER=disabled` to turn suggestions off explicitly.

Before requesting suggestions, the interface shows the model and the product context included in the request. CWE and architecture suggestions can be saved as threat drafts. Review them in the **Threats** view of the risk assessment, then confirm or reject them. Confirmation records the reviewer and time. Risk scoring is a separate step. IEC 62443 suggestions provide guidance for manual review.

In **Risk assessment → Requirements**, open **AI review** on a saved requirement. The model reviews the acceptance criteria and verification method against the titles and effective states of linked tests and the availability of linked attachments. Its suggestions cite the data used in that review. Team members can accept suggestions for follow-up or dismiss them with a comment. A changed requirement or changed verification data requires a new check before acceptance. The decision records the reviewer and time alongside the original context. The requirement, test results and evidence links keep their existing status.

In the canvas, open **Analyse → Architecture check → AI architecture review** to check the saved diagram for gaps in component, interface and operating-assumption documentation. The model cites diagram elements that can be highlighted in the canvas. Accept suggestions for follow-up or dismiss them with a comment. The decision records the reviewer, time and original review context. A changed diagram context requires a fresh check before acceptance. The rule-based architecture check runs as usual.

In **Risk assessment → Risks**, edit a risk and open **AI plausibility review**. Check the saved initial, target and residual ratings, their rationale, the progress of linked measures and the availability of decision evidence. Each suggestion cites its review context. Team members can accept suggestions for follow-up or dismiss them with a comment. A changed assessment or changed review context requires a fresh check before acceptance. Review decisions record the reviewer and time. Change ratings and risk acceptance through their existing workflows.

In a component's **Tests** tab, open **AI test drafts**, choose a saved product security requirement and request draft cases. Review and edit the title, preconditions, steps and expected result, then save an individual draft as an untested manual test. The test records the source requirement revision and who reviewed it. Changes to the requirement or component context require a new draft. Use the requirement register's linked tests when adding an existing test to verification coverage.

When editing a saved requirement, open **AI evidence suggestions** to compare its criteria with up to 30 unlinked file names from the same product. If more files are available, names with words matching the requirement are compared first. Open suggested files to check their contents and select the ones you want. The existing requirement form saves the selected links and checks whether those files are still available.

In **Reports & exports → Version comparison → Release impact review**, select a release and open **AI summary of changes**. The summary describes recorded release follow-up items and cites the checklist entries behind each observation. It uses up to 30 entries, with open items first. Team members can accept or dismiss the summary with a comment. A changed checklist requires a fresh summary before acceptance.

In the **Portfolio**, open **AI management summary** and select a product. The summary uses the working version’s portfolio metrics. Each observation links to the group of metrics saved with the summary. Accept it for follow-up or dismiss it with a comment. A change to the metrics requires a fresh summary before acceptance.

When using offline mode, set `CRC_AI_OFFLINE_ORIGIN` to the exact origin of your trusted internal endpoint, for example `http://ollama:11434`, to enable the OpenAI-compatible integration. Keep that origin reachable within the isolated network. [AI data flow and offline operation](data-flows.md)

### Jira Cloud work items

Set `JIRA_CLOUD_URL` to your Jira Cloud site, for example `https://your-company.atlassian.net`. Set `JIRA_EMAIL` and `JIRA_API_TOKEN` to a Jira account and its API token for site-based basic authentication. Give that account browsing access only to the Jira projects needed for this integration. Set `JIRA_PROJECT_MAP` to a JSON object mapping CyberRisk Canvas product IDs to Jira project keys, for example `{"canvas-product-id":"ENG"}`. The `projects` table contains each product's `id` and `name`.

Restart the app after configuring these server variables. Product team members can open **Jira** on a measure in the list or Kanban view, enter an existing issue key, and refresh its status on demand. The request to Jira contains the issue key and asks for the Jira project and status. Canvas stores the key, last status, and time of the successful refresh. The next working version carries the link forward, and the released version retains its recorded status.

Configure webhooks in the admin area or set `SMTP_URL` and the mail settings for new findings, actively exploited vulnerabilities, and reporting or support deadline reminders. The app tracks Art. 14 reporting cases. Use the relevant reporting platform to submit them.

For an external scan schedule, configure `CVE_SCAN_SECRET` in the app environment and send a bearer-authenticated `POST` to `/api/internal/cve-scan`. The optional Compose `cve-scan` profile calls this endpoint on a timer. The profile and app service must use the same secret.

### Single sign-on

Pass the appropriate variables into the app environment for your identity provider. For Docker Compose, add them to the app service's `environment` or to an environment file referenced by that service.

| Provider | Variables | Callback URL |
| --- | --- | --- |
| OpenID Connect | `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, optional `OIDC_NAME` | `${APP_URL}/api/auth/callback/oidc` |
| Microsoft Entra ID | `ENTRA_ID_TENANT_ID`, `ENTRA_ID_CLIENT_ID`, `ENTRA_ID_CLIENT_SECRET` | `${APP_URL}/api/auth/callback/microsoft-entra-id` |

Accounts are provisioned on first sign-in using a verified email address. Generic OIDC must return `email_verified: true`. Entra ID must return the [`verified_primary_email` optional ID-token claim](https://learn.microsoft.com/en-us/entra/identity-platform/optional-claims-reference). An administrator assigns new users to a product team. Email and password sign-in stays available.

## CI/CD and the release gate

Create a project-scoped CI token (`crci_…`) in **Operations → CI/CD**. Set it in your pipeline's secret store. The token grants access to the project's `/api/ci/*` endpoints.

```bash
export CRC_URL=https://canvas.example.com CRC_TOKEN=crci_...
curl -fsS "$CRC_URL/ci/crc.sh" -o crc.sh
sh crc.sh sbom=sbom.cdx.json secrets=secrets.sarif vulnscan=vuln.sarif
```

After a manual or CI release, open **Release impact review** in the version comparison. The checklist compares the release snapshot with the previous release. It identifies changes to protection assumptions and flags related risk decisions, tests and evidence for review. Select a release and record a comment for each reviewed item. Releases without a comparable baseline show that status.

Use the [GitHub Action](../ci/action.yml) or [GitLab template](../ci/gitlab-ci.yml) for a managed pipeline integration. SBOM submissions for the gate use CycloneDX 1.6 or newer or SPDX 3.0.1. Submit SAST, vulnerability-scanning and secret-scanning results as SARIF 2.1.0. For multi-part products, upload each run with its own `part` such as `frontend`, `backend`, or `image`.

The gate can require scan sources, fail on findings or untriaged vulnerabilities, and check open high-severity architecture findings across the product's diagrams with `require=model`. Security tests linked to CI use the latest result for their source and version.

- To release from CI, set `CRC_RELEASE` or the GitHub Action's `release` input. A successful release freezes the diagrams evaluated by the gate. Retrying the same release label is idempotent.
- Each new CI release archives the effective threshold, required sources, selected runs and the gate results. Download `release-gate.json` in the release evidence bundle or use a project CI token with `GET /api/ci/release?version=2`. Manual releases and older versions without a recorded gate decision return `404` from this endpoint.
- In **Reports & exports → Measures**, select a released product version and download its evidence ZIP. `release-basis.json` contains the CRA checklist and operating profile recorded at release. New releases also preserve the risk scoring method. For new CI releases, the file includes the findings, applied policies, waiver reasons and architecture decisions evaluated by the gate. Older releases include the inputs recorded at the time.
- For issue synchronization, use the Action's `issues` input, the GitLab `.crc-issues` job, or [`sync-issues.sh`](../public/ci/sync-issues.sh). The pipeline supplies the issue tracker credentials.
- To show gate results on a pull or merge request, use the Action's `comment` input or the GitLab template's JUnit report and optional merge-request comment.

## Move a product to another installation

On the product list, choose **Export** on a product card to download its working version, then **Import** in the other installation. The import always creates a new personal product and never changes an existing one. Both installations need a version of the app that supports the archive format.

The ZIP contains diagrams with risks, measures and tests, product data, requirements, IEC 62443 level assessments, SBOMs with triage decisions, the project threat library and uploaded files, up to 200 MB. Released versions, reviews, comments, risk history, Jira links, CI results and tokens, CSAF documents and reporting cases stay in the source installation. Assigned accounts and deputies are removed because accounts differ between installations. Vulnerability findings appear after the new installation has looked up the SBOM components.

## API and exports

The product's **SBOM & vulnerabilities** tab sorts findings by remediation priority. Expand the priority on a finding to see the decision. An unresolved CISA KEV finding is urgent. High or critical severity, an internet-facing deployment with high asset protection needs, or elevated EPSS with additional context can raise priority. The component details show confirmed assets and verified measures for review alongside the finding's current disposition.

In a finding's **Architecture** column, expand the directly connected data flows to review their modelled direction and purpose. The list follows the deployment links for the package version. Links in the working version open the connection details in the canvas. Released versions show the connections from their archived diagrams.

In **Documents → CRA release dossier**, select a frozen product version. The ZIP contains the Annex VII documentation overview, archived architecture, risk and verification records, release basis and any recorded SBOM inventory in `dossier.pdf` and `dossier.json`. It also includes the generated Annex II and declaration drafts when the release captured their source data. Original PDFs linked to Annex VII and files linked to measures, requirements or risk decisions stay with that release. The coverage table identifies missing material and drafts, including gaps in older releases.

Your instance serves the interactive OpenAPI documentation at `/api/api-docs` and the specification at `/api/openapi.json`. For supported product endpoints, create a bearer token in **Settings → API Keys**.

```bash
BASE=https://canvas.example.com
TOKEN=crc_your_key_here
PROJECT=your_project_id

# Upload an SBOM to the working version.
curl -f -H "Authorization: Bearer $TOKEN" \
  -F "file=@sbom.cyclonedx.json" "$BASE/api/projects/$PROJECT/sbom"

# List vulnerabilities for a frozen version.
curl -f -H "Authorization: Bearer $TOKEN" \
  "$BASE/api/projects/$PROJECT/vulnerabilities?version=1"
```

The version endpoints list and freeze product versions. The vulnerability endpoints list findings and store VEX decisions. CSAF and VEX exports aggregate advisory information across product versions. The app also provides SBOM, CRA Statement of Applicability, and OSCAL exports.
