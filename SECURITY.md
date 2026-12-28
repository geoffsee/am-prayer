# Security

Agent transcripts can contain source code, private paths, and secrets that were pasted into a prompt. Treat them as sensitive local data.

## Defaults

- Session discovery is local filesystem access.
- Git inspection is read-only.
- Raw transcripts are not uploaded to an AM Prayer service.

## Reporting

Report vulnerabilities privately to the repository maintainers. Include the affected command, version, and a minimal reproduction. Do not attach real session transcripts.
