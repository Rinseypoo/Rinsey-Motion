"""One line saying what the app cost during a gesture.

Arguments: build, gesture, process id, milliseconds taken, thread times before, thread times after
and the system's frame report. The thread times are the lines of /proc/<pid>/task/*/stat.
"""
import re, sys

build, gesture, pid, millis, before, after, frames = sys.argv[1:8]


def read(path):
    used = {}
    for line in open(path, errors='replace'):
        head, _, tail = line.rpartition(')')
        tid, _, name = head.partition(' (')
        fields = tail.split()
        if len(fields) > 12:
            # Time in the app's own code and in the system on its behalf, in ticks of 10 ms.
            used[tid] = (name, int(fields[11]) + int(fields[12]))
    return used


start, end = read(before), read(after)
spent = {tid: (name, max(0, ticks - start.get(tid, ('', 0))[1])) for tid, (name, ticks) in end.items()}
total = sum(t for _, t in spent.values()) * 10
screen = spent.get(pid, ('', 0))[1] * 10
script = sum(t for n, t in spent.values() if n.startswith('mqt') and 'js' in n) * 10
top = ', '.join(f'{n} {t * 10}' for n, t in sorted(spent.values(), key=lambda v: -v[1])[:4])

report = open(frames, errors='replace').read()


def find(pattern):
    found = re.search(pattern, report)
    return found.group(1) if found else '?'


print(
    f'{build:<4}{gesture:<7} over {int(millis) / 1000:5.1f} s | processor ms: all {total:6}, screen thread {screen:6}, '
    f'script thread {script:6} | screens drawn {find(r"Total frames rendered: (\d+)"):>4}, '
    f'late {find(r"Janky frames: \d+ \(([\d.]+%)"):>7}, half within {find(r"50th percentile: (\d+)"):>3} ms, '
    f'nine in ten within {find(r"90th percentile: (\d+)"):>4} ms | busiest: {top}'
)
