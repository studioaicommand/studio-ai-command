# Builds worker.mjs from src/ (the source of truth since v109): the files listed in src/ORDER, joined in order.
# Edit the files in src/ directly. The old patch chain (legacy/) is kept for history only.
# The app version (var APP = { "v": ... }) is stamped from a hash of the source, so every change gets a new
# version automatically (the deploy uses it to confirm the new code is live).
import os, re, hashlib
order = [l.strip() for l in open('src/ORDER') if l.strip()]
# v279 each module is wrapped in markers so the client build can leave Studio-only modules out (scripts/client-build.mjs)
# (the last module gets no end marker, so the worker still ends with "};" for every completeness check)
out = ''.join('/*@mod:' + f[:-4] + '*/\n' + open(os.path.join('src', f)).read().rstrip('\n') + '\n' + ('/*@end:' + f[:-4] + '*/\n' if i < len(order) - 1 else '') for i, f in enumerate(order))
pat = re.compile(r'var APP = \{ "v": "[0-9a-f]+"')
assert len(pat.findall(out)) == 1, 'APP version marker not found exactly once'
v = hashlib.sha256(pat.sub('var APP = { "v": ""', out).encode()).hexdigest()[:10]
out = pat.sub('var APP = { "v": "' + v + '"', out)
open('worker.mjs', 'w').write(out)
print('worker.mjs built from', len(order), 'source files,', len(out), 'bytes, version', v)
# v241 (NICE 3): the client build, the same code without Studio's own data (scripts/client-build.mjs).
import subprocess
subprocess.run(['node', 'scripts/client-build.mjs', 'worker.mjs', 'worker-client.mjs'], check=True)
