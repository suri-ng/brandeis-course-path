# Refreshing the prepared catalog

The application serves `data/catalog.json`; it does not fetch Brandeis pages
while a student is using the application. Refresh this artifact when a
configured Brandeis subject listing changes.

## Refresh procedure

1. Activate the backend virtual environment and install dependencies if needed:

   ```powershell
   cd backend
   .\.venv\Scripts\python.exe -m pip install -r requirements.txt
   ```

2. Review `app/catalog_sources.py`. Add or update owner-maintained subject URLs
   there. URLs must use HTTPS, the `www.brandeis.edu` host, and the Brandeis
   subject-listing path format.

3. Run the parser tests before refreshing:

   ```powershell
   .\.venv\Scripts\python.exe -m pytest -q
   ```

4. Fetch the configured pages and replace the prepared artifact:

   ```powershell
   .\.venv\Scripts\python.exe -m app.prepare_catalog
   ```

5. Read every warning. A warning that contains only a standing, permission,
   training, or background-knowledge requirement may legitimately have no
   course-code graph edge. Investigate warnings that visibly contain a course
   code.

6. Run the tests again and review the reported course, node, and edge counts:

   ```powershell
   .\.venv\Scripts\python.exe -m pytest -q
   ```

7. Review and commit `data/catalog.json` together with any intentional parser,
   fixture, test, or configured-source changes.

## Extraction policy

Only the parenthesized course-number accordions are treated as canonical course
listings. Requirement-category accordions such as Writing Intensive and Oral
Communication repeat courses and are excluded. Cross-listed accordions are
also intentionally excluded for the current MVP.

Prerequisite course codes that are referenced by canonical courses but are not
listed in the configured pages remain in the graph as code-only external nodes.

## Failure and fixture behavior

The refresh writes `data/catalog.json` only after every configured page has
been fetched and parsed successfully. A fatal fetch, extraction, or parsing
failure leaves the previous artifact untouched. A malformed individual entry
is reported with a warning and skipped, so investigate such warnings before
accepting the refreshed artifact.

`tests/fixtures/cosi.html` is stable test input, not a runtime fallback. Live
Brandeis changes do not modify it automatically. Update the fixture manually
only when intentionally teaching the parser a new representative HTML shape,
and add a regression test for that shape.
