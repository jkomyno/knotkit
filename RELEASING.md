# Releasing Knotkit

Knotkit publishes one package, `knotkit`. Every module ships in the same release at the same version, so a release has
one version, one changelog, and one trusted publisher. Changesets manages the version and the changelog. Private
`problems/*` workspaces are excluded from versioning, tagging, and publication.

## Recording a change

1. Run `bun --bun run changeset` at the repository root.
2. Select `knotkit`.
3. Choose the version type: patch, minor, or major. A breaking change to any module is a breaking change to `knotkit`.
4. Write a short summary that opens with the module it changes, such as `heap: add pushPop`; it becomes the changelog
   entry.
5. Commit the generated file under `.changeset/`.

Add a changeset only for a consumer-visible change, and only once `knotkit` is published on npm.

## Ongoing release path

The **Release** workflow in `.github/workflows/release.yaml` opens or updates version pull requests on pushes to `main`.
Enable **Allow GitHub Actions to create and approve pull requests** in
[Settings → Actions → General](https://github.com/jkomyno/knotkit/settings/actions). A maintainer can start CI on a
version pull request by selecting **Approve workflows to run**.

- A version pull request contains the version bump and the changelog. The same step, `bun run version-packages`,
  rebuilds the package, regenerates `packages/capabilities.json`, which records the version, and restamps the producer
  version in the two scalar-sketch fixtures that pin serialized bytes. The restamp of `sketch-vectors.json` refuses to
  write if any vector decodes to a different state, so only the version changes.
- A factory added since the last release carries the next version in its record's `since`. Set it in the version pull
  request, after the bump: `check:capabilities` rejects a `since` above the manifest version.
- When the Actions repository variable `NPM_PUBLISH_ENABLED` is set to `true`, Changesets can publish after the version
  pull request merges. The release command runs the complete repository checks and validates the packed tarball before
  publishing through [npm trusted publishing](https://docs.npmjs.com/trusted-publishers).

Pull requests publish an installable preview of `knotkit` through [pkg.pr.new](https://pkg.pr.new).

## One-time bootstrap

npm configures a trusted publisher only for a package that already exists, so the first publication is manual. Enable
automated publishing after completing these steps.

1. Make the repository public. npm generates provenance only for a public source repository.
2. From a clean `main` checkout, authenticate with `npm login`.
3. Run `bun --bun run release`. It runs the complete verification suite and then `changeset publish`.
4. Confirm the publication with `npm view knotkit version`, which reports `0.1.0`.
5. Configure the trusted publisher. It needs npm 11.10 or later and two-factor authentication on the account:

   ```bash
   npm trust github knotkit --repository jkomyno/knotkit --file release.yaml
   ```

6. Run `npm logout`. Local registry authentication is not part of the ongoing release path.
7. Set the Actions repository variable `NPM_PUBLISH_ENABLED` to `true`.

Create the `knotkit` organization on npm as well, without publishing to it, so that nobody else can publish under the
`@knotkit` scope.
