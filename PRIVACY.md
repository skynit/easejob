# Privacy Policy

EasyJob Resume Autofill is a local-first browser extension.

## Data Stored Locally

The extension stores these items in browser local extension storage:

- DeepSeek API base URL, selected model, and user-provided API key.
- Candidate profile data generated from a resume or edited manually.

The project does not run a backend service and does not collect telemetry.

## Data Sent To DeepSeek

The extension sends data to DeepSeek only when the user explicitly performs one of these actions:

- Uploads a resume and asks EasyJob to parse it.
- Analyzes the active page to generate a fill plan.

For fill plans, EasyJob sends the candidate profile and a snapshot of visible form fields on the active tab. The extension never sends cookies intentionally, never reads page credentials, and never submits applications.

## API Key Notice

The user-provided DeepSeek API key is stored locally. Browser extensions cannot protect a local user-provided key as strongly as a backend service. Users should treat the extension as trusted local software and rotate their key if they suspect compromise.

## Contact

This open-source project is distributed under the MIT license. Please report privacy issues through the project repository.
