from __future__ import annotations

from app.core.page_context_service import PageContextService


def test_page_context_extracts_headings_safe_links_and_text() -> None:
    svc = PageContextService()
    html = """
    <html>
      <head><title>OCTA Guide</title></head>
      <body>
        <main>
          <h1>Overview</h1>
          <p>OCTA protects local browsing with Trafilatura text extraction and strict isolation.</p>
          <h2>Architecture</h2>
          <a href="/docs">Relative Docs</a>
          <a href="https://example.org/spec">External Spec</a>
          <a href="javascript:alert(1)">Unsafe Link</a>
        </main>
      </body>
    </html>
    """
    ctx = svc.extract_from_html(tab_id="tab-1", url="https://example.com/start", html=html)
    assert ctx.title == "OCTA Guide"
    assert len(ctx.headings) == 2
    assert ctx.headings[0].level == 1
    assert ctx.headings[0].text == "Overview"
    assert [l.href for l in ctx.links] == [
        "https://example.com/docs",
        "https://example.org/spec",
    ]
    assert "Trafilatura" in ctx.text
    assert svc.get_tab_context("tab-1") is not None
    svc.clear_tab_context("tab-1")
    assert svc.get_tab_context("tab-1") is None
