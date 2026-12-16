# Vendor bulk import

Users with `vendors:write` can select **Import Vendors** on the Vendors page.
Download the CSV or XLSX template in the dialog. The CSV example shows a
complete row. Upload at most 100 rows and 3 MB per file.

Required columns are Vendor Code, Vendor Name, Contact Person and Primary
Email. Additional Emails, Phone, Service Categories, Address, Remarks and
Active are optional. Separate multiple email addresses or categories with a
semicolon (`;`). Active accepts true/false and defaults to true when blank.
Use plain text cells in Excel. Formula cells are rejected.

Map unrecognized headings, review the rows and correct or remove invalid ones
before committing. Codes are normalized to uppercase and are unique within
the organization. Existing and repeated codes are skipped without updating
records. Shared primary emails produce a warning for review. To import valid
rows while skipping invalid ones, explicitly confirm partial import.

The server derives the organization from the authenticated session and
revalidates on commit. A transaction creates vendors, contacts and audit
records together. Retrying the same request with its original idempotency
key returns the saved result. Import does not send email or create vendor
access tokens.

The additive `20261216150000_vendor_import_batches` migration stores import
results for safe retries. Apply it through the normal deployment migration
process before enabling the new backend.
