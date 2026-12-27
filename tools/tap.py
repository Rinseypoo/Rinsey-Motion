"""Prints the centre of the first UI element whose text or description matches."""
import re, sys, xml.etree.ElementTree as ET

want = sys.argv[2]
for node in ET.parse(sys.argv[1]).iter('node'):
    if want in (node.get('text'), node.get('content-desc')):
        x1, y1, x2, y2 = map(int, re.findall(r'\d+', node.get('bounds')))
        print((x1 + x2) // 2, (y1 + y2) // 2)
        break
else:
    sys.exit(f'not on screen: {want}')
