# Releasing Knotkit

Changesets manages package versions and changelogs. Private `problems/*` workspaces are excluded from versioning,
tagging, and publication.

## Recording a change

1. Run `bun --bun run changeset` at the repository root.
2. Select the packages the change affects.
3. Choose the version type: patch, minor, or major.
4. Write a short summary; it becomes the changelog entry.
5. Commit the generated file under `.changeset/`.

Add a changeset only for a consumer-visible change to a package that is already published on npm.

## Ongoing release path

Once the bootstrap below is complete, the **Release** workflow in `.github/workflows/release.yaml` does the rest:

- Pushing changesets to `main` opens or updates a version pull request with version bumps and changelogs.
- Merging that pull request runs the complete repository checks, validates the installed tarballs together, and lets
  Changesets publish public packages through [npm trusted publishing](https://docs.npmjs.com/trusted-publishers). No
  long-lived npm token is involved.

Pull requests publish installable previews through [pkg.pr.new](https://pkg.pr.new) whenever the repository contains
package manifests under `packages/`.

## One-time bootstrap

npm trusted publishers can only be configured for packages that already exist, so the first publication is manual. The
Release workflow stays disabled until these steps are complete.

1. From a clean `main` checkout, authenticate with `npm login`.
2. Run `bun --bun run release`. It runs the complete verification suite and then `changeset publish`.
3. Confirm that every `@knotkit/*` package reports version `0.1.0` with `npm view <package> version`.
4. Run `npm logout`. Local registry authentication is not part of the ongoing release path.
5. Make the repository public and configure a trusted publisher for each package using `jkomyno/knotkit` and
   `.github/workflows/release.yaml`.
6. Remove only the disabled job guard from the Release workflow.
