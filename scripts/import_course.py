"""Build the bundled outline from the expanded Udemy curriculum HTML export."""
import json
import re
import sys
from pathlib import Path

from lxml import html


def text_at(node, suffix):
    matches = node.xpath(f'.//*[contains(@class,"__{suffix}")]')
    return " ".join(matches[0].text_content().split()) if matches else ""


def folder(number, title):
    clean = re.sub(r'[^\w\s.-]', ' ', title)
    clean = ' '.join(clean.split())[:60].rstrip(' .')
    return f'{number:02d} - {clean}'


def read_course(source):
    document = html.fromstring(source.read_text(encoding='utf-8'))
    sections = []
    for number, heading in enumerate(document.xpath('.//h3'), 1):
        panel = heading.getparent().getparent()
        title = heading.xpath('.//span[contains(@class,"__section-title")]')[0].text_content().strip()
        stats = panel.xpath('.//*[@data-purpose="section-content-stats"]')[0].text_content()
        duration = stats.split('•')[-1].strip()
        lessons = []
        for index, item in enumerate(panel.xpath('.//ul/li'), 1):
            name = text_at(item, 'course-lecture-title')
            icon = item.xpath('.//use/@*')[0].removeprefix('#icon-')
            kind = {'video': 'Video', 'article': 'Article', 'code': 'Exercise',
                    'lightbulb': 'Quiz', 'assignment': 'Assignment'}.get(icon, icon.capitalize())
            assert name
            lessons.append(dict(title=name, kind=kind, duration=text_at(item, 'item-content-summary'),
                                folder=folder(index, name), description=text_at(item, 'item-description')))
        assert sum(bool(x['duration']) for x in lessons) == int(stats.split()[0])
        sections.append(dict(title=title, folder=folder(number, title), duration=duration, lessons=lessons))
    assert len(sections) == 40 and sum(len(s['lessons']) for s in sections) == 774
    assert sum(bool(x['duration']) for s in sections for x in s['lessons']) == 727
    return sections


if __name__ == '__main__':
    target = Path(__file__).resolve().parents[1] / 'src/data/course.json'
    target.write_text(json.dumps(read_course(Path(sys.argv[1])), ensure_ascii=False, indent=2) + '\n',
                      encoding='utf-8')

