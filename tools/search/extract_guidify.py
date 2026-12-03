"""Extract exact draft resource titles/anchors; link to source until a private origin is approved."""
from html.parser import HTMLParser
from urllib.parse import quote

class Catalogue(HTMLParser):
    def __init__(self, source):
        super().__init__(); self.source=source; self.rows=[]; self.row=None; self.capture=None
    def handle_starttag(self, tag, attrs):
        attrs=dict(attrs)
        if tag=='article' and attrs.get('id'):
            anchor=attrs['id']; line=self.getpos()[0]
            self.row={'id':'guidify:'+anchor,'category':'resources','catalogue':'Guidify Business Library','anchor':anchor,'status':'draft','published':False,'title':'','summary':'','source':self.source,'url':self.source+'#L'+str(line)}
        if self.row and tag in {'h2','p'}:self.capture='title' if tag=='h2' else 'summary'
    def handle_data(self, data):
        if self.row and self.capture:self.row[self.capture]+=data
    def handle_endtag(self, tag):
        if tag in {'h2','p'}:self.capture=None
        if tag=='article' and self.row:
            self.row['summary']=self.row['summary'][:600];self.rows.append(self.row);self.row=None

def extract(html, source):
    parser=Catalogue(source);parser.feed(html)
    if len({r['anchor'] for r in parser.rows})!=len(parser.rows) or any(not r['title'] for r in parser.rows):raise ValueError('Invalid Guidify catalogue')
    return parser.rows
