# Reads source only, for the second round's candidates. Nothing is installed or run.
import urllib.request,tarfile,re,pickle,sys,os,threading
from concurrent.futures import ThreadPoolExecutor
keep=re.compile(r'\.(ts|tsx|js|jsx|mjs|cjs|prisma|sql|vue|svelte)$|package\.json$|\.env[\w.]*$|docker-compose[\w.]*\.ya?ml$|LICENSE|README\.md$|schema\.graphql$')
bad=re.compile(r'(^|/)(node_modules|dist|build|\.next|public|vendor|assets)/|\.min\.|lock|\.stories\.')
P='out';os.makedirs(P,exist_ok=True)
def one(r):
  f=f"{P}/{r.replace('/','__')}.pkl"
  if os.path.exists(f): return
  out={};n=0
  try:
    q=urllib.request.Request(f'https://codeload.github.com/{r}/tar.gz/HEAD',headers={'User-Agent':'survey'})
    with urllib.request.urlopen(q,timeout=60) as h, tarfile.open(fileobj=h,mode='r|gz') as t:
      for m in t:
        n+=1
        if n>9000: out={'TOOBIG':''};break
        p=m.name.split('/',1)[-1]
        if m.isfile() and m.size<200000 and keep.search(p) and not bad.search(p): out[p]=t.extractfile(m).read().decode('utf8','ignore')
        elif n==1 : out['ROOT']=m.pax_headers.get('comment') or t.pax_headers.get('comment','') or m.name
  except Exception as e: out={'ERR':repr(e)}; return
  code={k:t for k,t in out.items() if re.search(r'\.(ts|tsx|js|jsx|mjs|cjs|vue|svelte)$',k) and not re.search(r'(?i)test|spec|e2e|mock',k)}
  has=lambda p:any(re.search(p,t) for t in code.values())
  if not has('constructEvent') or not (has(r'''mode:\s*['"]payment''') or has(r'paymentIntents\s*\.\s*create\s*\(')): return
  # Keep what matters for reading: payment, order, cart and stock code, settings and the data model.
  want=re.compile(r'(?i)stripe|payment|checkout|webhook|order|booking|refund|cart|stock|inventory')
  out={k:t for k,t in out.items() if k not in code or want.search(k) or (re.search(r'(?i)stripe',t) and not k.endswith('.tsx')) or re.search(r'(?i)(server|app|index|main|env|auth|middleware|schema)[\w.-]*\.(ts|js|mjs)$',k)}
  out['FILES']='\n'.join(code)
  pickle.dump(out,open(f,'wb'))
ls=[l.strip() for l in open(sys.argv[1])]
with ThreadPoolExecutor(14) as x: list(x.map(one,ls))
