<h1 align="center">CyberRisk Canvas</h1>

<p align="center">Open-source product security engineering for connected products.</p>

<p align="center">
  <a href="https://cyberriskcanvas.com">Demo</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="docs/guide.md">Documentation</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

<p align="center">
  <a href="https://cyberriskcanvas.com">
    <img src="docs/demo.gif" width="720" alt="CyberRisk Canvas showing architecture components, trust boundaries, and a STRIDE threat assessment">
  </a>
</p>

Model your product, track its risks, and keep the evidence behind every release. CyberRisk Canvas is self-hosted and built for teams working with the EU Cyber Resilience Act and IEC 62443.

- **Model risks.** Draw components, data flows and trust boundaries. Assess STRIDE threats, assign risk owners, and schedule reviews.
- **Trace the evidence.** Link requirements, measures, tests and evidence. Find gaps in the working version and retain release snapshots for audits.
- **Manage product vulnerabilities.** Import CycloneDX or SPDX SBOMs, triage findings, and track CRA reporting with VEX and CSAF exports.
- **Check releases in CI.** Upload scan results, enforce a release gate, and compare architecture, risks and SBOMs across versions.

## Quick start

With Docker and Docker Compose installed, download the release configuration.

```bash
base=https://raw.githubusercontent.com/cyberriskcanvas/cyberriskcanvas-app/main
curl -fLO "$base/docker-compose.yml"
curl -fLO "$base/.env.example"
cp .env.example .env
```

Set `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `POSTGRES_PASSWORD`, and `NEXTAUTH_SECRET` in `.env`. Generate the auth secret with `openssl rand -base64 32`. For a local install, set `APP_URL=http://localhost:3000`.

```bash
docker compose up -d
```

Open [localhost:3000](http://localhost:3000) and sign in with the admin credentials you configured.

See the [data flows and offline setup](docs/data-flows.md) for connected and isolated deployments.

## Contribute

See the [contribution guide](CONTRIBUTING.md) to work on the app or its documentation. Report security issues through our [security policy](SECURITY.md).

CyberRisk Canvas is licensed under [Apache 2.0](LICENSE).
