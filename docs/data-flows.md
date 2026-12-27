# Data flows and offline operation

CyberRisk Canvas stores product data in the deployment's PostgreSQL instance and keeps uploaded documents and evidence in the deployment's file storage. Redis buffers collaborative edits and supports runtime coordination. Browser sessions, collaboration and CI use the deployment's own URLs. CI runners and scanners are operated separately and may have their own network connections.

| Connection | When it runs | Data sent |
| --- | --- | --- |
| OSV API | SBOM import and scheduled or triggered rescans | Versioned package URLs in batches and advisory IDs for details. The raw SBOM stays in the deployment. Set `CRC_OSV_URL` to an OSV-compatible base URL ending in the API version, such as `https://api.osv.dev/v1`. |
| CISA KEV | After imports and rescans when the catalogue cache needs refreshing | A request for the entire catalogue. The app does not send its findings or CVE list. Set `CRC_KEV_URL` to a compatible JSON feed. |
| FIRST EPSS | During rescans | CVE IDs from the local advisory catalogue. Set `CRC_EPSS_URL` to an API endpoint that accepts the FIRST EPSS query and response formats. |
| Configured Anthropic or OpenAI-compatible model | When a signed-in user with product access requests a suggestion and a model is configured | A prompt with the selected context. It may include component labels, types, descriptions, target security levels, diagram names, assets and threat names. For a requirement review it includes saved requirement text, linked test titles and effective states, and attachment availability. Attachment contents, names and identifiers are omitted. An architecture review uses saved component and interface descriptions, zone assignments and configured assumption types, with local references in place of internal IDs. A risk plausibility review includes saved ratings and rationales, threat details, linked measure descriptions and states, and counts of linked and available decision evidence files. Test drafting sends the selected requirement title, acceptance criteria and verification method, and the target component name and type. Evidence matching shares the saved requirement, its acceptance criteria and verification method, and up to 30 unlinked file names from that product. Model references stand in for internal file IDs, and file contents stay in Canvas. A release impact summary shares release numbers, checklist counts and up to 30 item categories, reasons, review states and non-evidence labels and locations. Internal IDs, evidence names and review comments stay in Canvas. A management summary shares one product’s working version number, counts and status flags from the portfolio. Names, identifiers and free text stay in Canvas. A configured API key authenticates the request. |
| Jira Cloud | When a team member links or refreshes an issue on a measure | The issue key and a request for its project and status. Configured service credentials authenticate the request. |
| OIDC or Microsoft Entra ID | When a user signs in through a configured external identity provider | Standard OIDC sign-in and token exchange. Verified account information from the provider identifies the local user. |
| Notification webhooks and SMTP | When configured and a finding or deadline triggers a notification. Administrators can also test webhooks. | Depending on the alert, this can include product and component names, package versions, advisory IDs, severity, reporting or support deadlines and links to the deployment. SMTP receives recipient addresses and message content. |
| Swagger UI via jsDelivr | When the interactive API documentation opens in the browser | Browser requests for the Swagger JavaScript and CSS assets. The UI loads the OpenAPI definition from the deployment. |
| Build and install tooling | When pulling images, installing dependencies or building from source | Image and package requests to their registries and requests to Google Fonts when Next.js builds the bundled fonts. Prebuilt images already contain the font assets. |

Links to public advisories, reporting services or source repositories open the destination when clicked. External image URLs embedded in content can cause browser requests when that content is viewed. Apply your deployment's network policy to clients, runners and servers when operating in an isolated environment.

## Configure an offline deployment

Load the built image and its PostgreSQL and Redis images into the offline environment. Set `CRC_OFFLINE_MODE=1` and restart the app. Use a local account for sign-in. This setting disables requests to OSV, KEV, EPSS, model providers by default, Jira, external identity providers, webhooks and SMTP in the app. Interactive API documentation is replaced by the locally served OpenAPI JSON. Previously recorded findings, KEV flags, EPSS scores and triage remain accessible. Apply network rules to enforce isolation at the deployment boundary. A trusted internal OpenAI-compatible model can be explicitly enabled by setting `CRC_AI_OFFLINE_ORIGIN` to its exact origin. Anthropic remains disabled in offline mode.

For local matching, place an operator-approved JSON catalogue in the `advisories` directory next to the standard Compose file. Compose mounts the directory read-only at `/data/advisories`. Set `CRC_ADVISORY_FILE=/data/advisories/catalogue.json`. Set `CRC_ADVISORY_DIR` to use a different host directory. For a direct install, set `CRC_ADVISORY_FILE` to a readable absolute path.

The catalogue is a JSON object with `version: 1` and `packages`. Each key is the exact versioned package URL as it appears in the SBOM. The corresponding array contains full OSV advisory objects for that version. This format expects matches that have already been evaluated for each package version. Here is a minimal example with synthetic data.

```json
{
  "version": 1,
  "packages": {
    "pkg:npm/example-library@1.2.3": [
      {
        "id": "EXAMPLE-2027-001",
        "summary": "Example advisory for the installed version",
        "database_specific": { "severity": "HIGH" }
      }
    ],
    "pkg:npm/example-library@1.2.4": []
  }
}
```

An explicit empty array means the catalogue checked that version and supplies no matches. A missing key, missing file or invalid file leaves previously stored matches intact and counts the package as unchecked. The import summary reports unchecked versions. Use a verified catalogue and keep it current. Successful lookups reconcile the shared matches for that package version across products. EPSS scores and KEV flags remain at their last locally stored values in offline mode.

The catalogue is read on import or rescan and limited to 32 MiB. Replace it atomically, such as by renaming a complete file within the mounted directory. Use the usual rescan trigger to apply the updated file to existing products. If there is no local catalogue, you can set `CVE_SCAN_INTERVAL_HOURS=0` to suspend scheduled lookup attempts. Use the import's lookup coverage alongside existing findings when reviewing a release.
