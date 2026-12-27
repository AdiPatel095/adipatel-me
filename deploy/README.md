# Deploy adipatel.me

The site runs on Cloud Run from a container that Cloud Build builds from this repository.
An operator starts each release. On a design push to `main`, the [Historical Hall workflow](../docs/HISTORICAL_HALL.md)
archives the previous site in Git. It has no Cloud Run deployment step. Before a release, check that
the workflow succeeded and use a clean checkout of the updated `main` including any archive commit.

## Prerequisites

- Bash, Git, `jq`, and the Google Cloud CLI with the `beta` commands. Use an account that can create projects,
  link a billing account, enable APIs, create the repository and service account, and grant project IAM roles.
- The release account needs permission to submit Cloud Builds and act as `cloud-build-deployer`. The launch
  account needs permission to manage Cloud Run domain mappings and create record sets in the Cloud DNS zone
  for `adipatel.me`, and must be a verified owner of the domain.
  [Cloud Run domain mapping](https://docs.cloud.google.com/run/docs/mapping-custom-domains)
- Values that stay out of the repository, passed in the environment:
  - `BILLING_ACCOUNT`: the billing account ID (`XXXXXX-XXXXXX-XXXXXX`), for `bootstrap.sh`.
  - `DNS_PROJECT` and `DNS_ZONE`: the project and managed zone that hold the `adipatel.me` records, for `map-domain.sh`.

Each Cloud Run script takes the site's project ID as its argument. Add `--dry-run` to print the plan without making API
calls. Bootstrap reruns are safe: each step checks what exists and only creates what is missing, and it retries
transient consistency errors.

## Rollout

1. Check locally, then build and run the image.

   ```sh
   cargo test --release
   cargo run --release -- check
   cargo run --release -- test-browser
   docker build -t adipatel-me:local .
   docker run --rm --read-only -p 8080:8080 adipatel-me:local
   ```

   Review the site at 390×844, 768×1024, 1280×800 and 1920×1080.

2. Create or verify the project and release.

   ```sh
   site_project=<project-id>
   BILLING_ACCOUNT=<billing-account-id> ./deploy/bootstrap.sh "$site_project"
   ./deploy/release.sh "$site_project"
   ```

   Bootstrap links billing, enables the hosting APIs and IAM, and prepares the Artifact Registry repository
   and the Cloud Build identity. The release submits the committed tree to Cloud Build. The image build runs
   the tests and every check, so a failure stops before anything is pushed. Cloud Build then pushes the image
   and deploys it to `us-central1` with zero minimum instances. The script prints the service's `run.app` URL.

3. Map the domain once the `run.app` URL is verified.

   ```sh
   DNS_PROJECT=<dns-project-id> DNS_ZONE=<zone> ./deploy/map-domain.sh "$site_project"
   ```

   The script checks domain ownership and adds only missing A, AAAA and CNAME record sets from Cloud Run's
   mapping status, with a TTL of 300 seconds. After DNS and the managed certificates are ready, verify
   `https://adipatel.me`, the 301 from `https://www.adipatel.me` with path and query preserved, the
   HTTP-to-HTTPS 301 and the slashless-page 301.

## Cost

Cloud Run scales to zero at idle and up to three instances, with one vCPU and 256 MiB each. Cloud Run handles
HTTPS and serves the files from the image. Cloud Build, stored images and source archives, Cloud Logging and
Cloud DNS can still incur small charges.

## Rollback

Record the revision serving traffic before a release. To roll back, route all traffic to it again.

```sh
gcloud run revisions list --service=adipatel-me --region=us-central1 --project="$site_project"
gcloud run services update-traffic adipatel-me --region=us-central1 --project="$site_project" \
  --to-revisions="${previous_revision}=100"
```

Verify the service on its `run.app` URL and on the domain afterwards.
