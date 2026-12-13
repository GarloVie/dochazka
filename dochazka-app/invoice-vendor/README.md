# Local invoice dependencies

Pinned byte-for-byte distributions from npm. No dependency loading from a third-party host at runtime.

- `pdfjs-dist@6.5.438`, legacy browser build and module worker (Apache-2.0).
- `jspdf@4.2.1`, browser UMD bundle (MIT).
- `dejavu-fonts-ttf@2.37.3`, DejaVu Sans regular TrueType and upstream license notices.

The invoice reader does not render embedded documents, use workers from remote URLs, run document actions, or upload files. It extracts text from a maximum of five pages in its local worker.
