from __future__ import annotations

from html.parser import HTMLParser
from urllib.parse import urljoin, urlparse

from pydantic import BaseModel, Field

from app.extraction.webpage_extractor import extract_text_from_html, split_sentences


class PageHeadingItem(BaseModel):
    level: int
    text: str


class PageLinkItem(BaseModel):
    text: str
    href: str


class StructuredPageContext(BaseModel):
    tab_id: str
    url: str
    title: str
    text: str
    headings: list[PageHeadingItem] = Field(default_factory=list)
    links: list[PageLinkItem] = Field(default_factory=list)
    key_sentences: list[str] = Field(default_factory=list)


class _StructureParser(HTMLParser):
    def __init__(self, base_url: str) -> None:
        super().__init__()
        self.base_url = base_url
        self.title = ""
        self._in_title = False
        self._heading_level: int | None = None
        self._heading_buf: list[str] = []
        self._link_href: str | None = None
        self._link_buf: list[str] = []
        self.headings: list[PageHeadingItem] = []
        self.links: list[PageLinkItem] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        lower = tag.lower()
        attr_map = dict(attrs)
        if lower == "title":
            self._in_title = True
        elif lower in {"h1", "h2", "h3"} and len(self.headings) < 30:
            self._heading_level = int(lower[1])
            self._heading_buf = []
        elif lower == "a" and len(self.links) < 40:
            href = (attr_map.get("href") or "").strip()
            if href:
                resolved = urljoin(self.base_url, href)
                parsed = urlparse(resolved)
                if parsed.scheme in {"http", "https"}:
                    self._link_href = resolved
                    self._link_buf = []

    def handle_endtag(self, tag: str) -> None:
        lower = tag.lower()
        if lower == "title":
            self._in_title = False
        elif self._heading_level is not None and lower == f"h{self._heading_level}":
            text = " ".join("".join(self._heading_buf).split())
            if text:
                self.headings.append(PageHeadingItem(level=self._heading_level, text=text[:180]))
            self._heading_level = None
        elif lower == "a" and self._link_href is not None:
            text = " ".join("".join(self._link_buf).split()) or self._link_href
            self.links.append(PageLinkItem(text=text[:140], href=self._link_href))
            self._link_href = None

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self.title += data
        if self._heading_level is not None:
            self._heading_buf.append(data)
        if self._link_href is not None:
            self._link_buf.append(data)


class PageContextService:
    """Maintains tab-specific webpage context, headings, links, and summaries."""

    def __init__(self) -> None:
        self._tab_contexts: dict[str, StructuredPageContext] = {}

    def extract_from_html(
        self,
        tab_id: str,
        url: str,
        html: str,
        max_chars: int = 8000,
    ) -> StructuredPageContext:
        struct = _StructureParser(base_url=url)
        struct.feed(html[:256 * 1024])
        struct.close()

        text = extract_text_from_html(html)[:max_chars]
        sentences = split_sentences(text, limit=6)
        ctx = StructuredPageContext(
            tab_id=tab_id,
            url=url,
            title=" ".join(struct.title.split()) or url,
            text=text,
            headings=struct.headings,
            links=struct.links,
            key_sentences=sentences,
        )
        self._tab_contexts[tab_id] = ctx
        return ctx

    def get_tab_context(self, tab_id: str) -> StructuredPageContext | None:
        return self._tab_contexts.get(tab_id)

    def clear_tab_context(self, tab_id: str) -> None:
        self._tab_contexts.pop(tab_id, None)
