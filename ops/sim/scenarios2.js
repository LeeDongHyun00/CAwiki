// 추가 시나리오: 1~32장 모든 장에 상황이 하나 이상 있도록 채운다. 수치와 출력은 학습용 예시다.
window.SCENARIOS.push(
  {
    id: 'layers', chn: 3, ch: '3장', title: '새 서버만 DB에 연결하지 못한다',
    alert: '어제 추가한 앱 서버 app-4에서만 DB 연결이 "timed out"으로 실패합니다. 기존 서버 세 대는 정상입니다.',
    translate: '연결이 안 될 때는 아래 계층부터 올라갑니다. 이름을 주소로 바꾸는가(DNS), 그 주소까지 길이 있는가(IP), 그 포트가 열려 있는가(TCP), 그 위의 TLS와 인증은 되는가. 그리고 timeout과 refused는 다른 말입니다. timeout은 아무 답이 없다는 뜻이고, refused는 도착했지만 받는 프로세스가 없다는 뜻입니다.',
    bad: { err: 25, lat: 700 }, nodes: { app: 'warn', db: 'warn' },
    routes: [['user', 'lb', 'app', 'db']], drop: { node: 'app', p: 0.25 },
    cands: [['dns', 'DNS가 주소를 못 찾음'], ['route', '네트워크 경로 없음'], ['fw', '방화벽(보안 그룹)이 포트를 막음'], ['dbdown', 'DB가 꺼짐'], ['auth', '비밀번호나 권한 오류']],
    checks: [
      { k: 'scope', ask: '어느 서버에서 실패하는가?', cmd: '대시보드: 서버별 DB 연결 실패율',
        out: `app-1    0.0 %
app-2    0.0 %
app-3    0.0 %
app-4  100.0 %`,
        say: '세 대는 잘 붙습니다. DB는 살아 있습니다. app-4에만 있는 차이를 찾습니다.', kill: ['dbdown'] },
      { k: 'where', ask: '이름을 주소로 바꾸는가?', cmd: 'app-4$ dig +short db.internal',
        out: `10.0.20.15`,
        say: 'DNS는 정상입니다. 한 계층 위로 올라갑니다.', kill: ['dns'] },
      { k: 'where', ask: '그 주소까지 길이 있는가?', cmd: 'app-4$ ping -c 2 10.0.20.15',
        out: `64 bytes from 10.0.20.15: icmp_seq=1 time=0.41 ms
64 bytes from 10.0.20.15: icmp_seq=2 time=0.38 ms`,
        say: '패킷이 오갑니다. IP 계층의 길은 있습니다. 반대로 ping이 실패했다면 ICMP만 막힌 것일 수 있으니 포트 확인까지 해 보고 판단합니다.', kill: ['route'] },
      { k: 'confirm', ask: '그 포트가 열려 있는가?', cmd: 'app-4$ nc -zv -w 3 10.0.20.15 5432\napp-1$ nc -zv -w 3 10.0.20.15 5432',
        out: `nc: connect to 10.0.20.15 port 5432 (tcp) timed out

Connection to 10.0.20.15 5432 port [tcp/postgresql] succeeded!`,
        say: 'refused가 아니라 timeout입니다. DB는 듣고 있는데 app-4의 패킷만 중간에서 버려집니다. 인증 단계까지 가지도 못했습니다. 방화벽의 전형적인 모습입니다.', kill: ['auth'] },
      { k: 'confirm', ask: '방화벽 규칙은 누구를 허용하는가?', cmd: 'aws ec2 describe-security-groups --group-ids sg-db   /   describe-instances app-4',
        out: `sg-db  인바운드:  TCP 5432  출발지 sg-app
                 ICMP      출발지 10.0.0.0/16

app-1, app-2, app-3   보안 그룹: sg-app
app-4                 보안 그룹: sg-default`,
        say: 'DB는 sg-app에 속한 서버만 받습니다. app-4는 손으로 만들면서 기본 보안 그룹이 붙었습니다.', hit: 'fw' },
    ],
    cause: 'app-4에 앱 서버용 보안 그룹이 붙지 않아 DB 포트로 가는 패킷이 버려집니다.',
    fix: { label: 'app-4에 sg-app 보안 그룹 부여', cmd: 'aws ec2 modify-instance-attribute --instance-id i-app4 --groups sg-app', say: '규칙을 넓히는 대신 서버를 올바른 그룹에 넣습니다. 서버를 코드로 만들면 이런 차이가 생기지 않습니다.' },
    lesson: 'DNS, ping, 포트 순으로 올라가며 확인합니다. timeout은 방화벽, refused는 프로세스 없음입니다.',
  },
  {
    id: 'nat', chn: 4, ch: '4장', title: '새 서브넷의 서버가 외부로 나가지 못한다',
    alert: '새 서브넷 10.0.12.0/24에 띄운 서버에서만 결제사 호출이 전부 타임아웃입니다. 사내 서비스끼리는 잘 통신합니다.',
    translate: '안에서는 되고 밖으로만 안 된다면 나가는 길이 없는 것입니다. 사설 IP는 인터넷에서 돌아올 수 없는 주소라서 NAT를 거쳐야 하고, 어디로 보낼지는 서브넷의 라우팅 테이블이 정합니다.',
    bad: { err: 32, lat: 1100, pool: 72 }, nodes: { app: 'bad' },
    routes: [['user', 'lb', 'app', 'ext'], ['user', 'lb', 'app', 'db']], slow: { edge: 'app-ext', f: 0.05 }, drop: { node: 'app', p: 0.3 },
    cands: [['ext', '결제사 장애'], ['dnsx', '외부 DNS 조회 실패'], ['fw', '나가는 방향 방화벽'], ['route', '인터넷으로 가는 경로(NAT) 없음'], ['code', '코드 버그']],
    checks: [
      { k: 'scope', ask: '어느 서버에서 실패하는가?', cmd: '대시보드: 서브넷별 결제사 호출 성공률',
        out: `10.0.11.0/24  (기존)   100 %
10.0.12.0/24  (신규)     0 %`,
        say: '같은 코드, 같은 결제사인데 서브넷에 따라 갈립니다. 결제사도 코드도 아닙니다.', kill: ['ext', 'code'] },
      { k: 'where', ask: '주소는 찾는가?', cmd: '신규 서버$ dig +short api.pay.example',
        out: `198.51.100.40`,
        say: 'DNS는 됩니다. 사내 DNS 서버까지는 길이 있다는 뜻입니다.', kill: ['dnsx'] },
      { k: 'where', ask: '안쪽과 바깥쪽 중 어디가 안 되는가?', cmd: '신규 서버$ curl -m 5 -s -o /dev/null -w "%{http_code}\\n" http://10.0.11.20:8080/health\n신규 서버$ curl -m 5 -s -o /dev/null -w "%{http_code}\\n" https://api.pay.example/health',
        out: `200

000   (5초 뒤 타임아웃)`,
        say: 'VPC 안으로는 가고 인터넷으로는 못 갑니다.' },
      { k: 'confirm', ask: '이 서브넷의 라우팅 테이블은 어떻게 되어 있나?', cmd: 'aws ec2 describe-route-tables --filters Name=association.subnet-id,Values=subnet-12',
        out: `신규 서브넷   10.0.0.0/16 → local

기존 서브넷   10.0.0.0/16 → local
              0.0.0.0/0   → nat-0abc`,
        say: '신규 서브넷에는 0.0.0.0/0, 곧 "그 밖의 모든 곳"으로 가는 줄이 없습니다. 보안 그룹의 나가는 규칙은 전부 허용이라 방화벽은 아닙니다.', hit: 'route', kill: ['fw'] },
    ],
    cause: '새 서브넷의 라우팅 테이블에 기본 경로가 없어 인터넷으로 가는 패킷이 갈 곳을 찾지 못합니다.',
    fix: { label: '기본 경로를 NAT 게이트웨이로 추가', cmd: 'aws ec2 create-route --route-table-id rtb-12 --destination-cidr-block 0.0.0.0/0 --nat-gateway-id nat-0abc', say: '사설 서브넷은 NAT를 거쳐 나갑니다. 서브넷을 만들 때 라우팅 테이블 연결까지 한 묶음으로 코드에 둡니다.' },
    lesson: '안은 되고 밖만 안 되면 라우팅 테이블의 0.0.0.0/0 줄을 봅니다.',
  },
  {
    id: 'keepalive', chn: 8, ch: '8장', title: '하루에 몇 번, 까닭 모를 502',
    alert: '502가 드문드문 납니다. 배포와 무관하고 서버 지표도 정상입니다. 다시 시도하면 됩니다.',
    translate: '502는 로드밸런서가 뒤의 서버에게서 올바른 응답을 받지 못했다는 뜻입니다. 먼저 누가 만든 오류인지 가립니다. 앱 로그에 없는 502는 앱이 아니라 로드밸런서가 만든 것입니다.',
    bad: { err: 1.6 }, nodes: { lb: 'warn', app: 'warn' },
    routes: [['user', 'lb', 'app', 'db']], drop: { node: 'app', p: 0.12 },
    cands: [['bug', '앱 코드 오류'], ['restart', '앱 재시작'], ['load', '과부하'], ['keep', '유휴 연결 시간 설정 불일치'], ['net', '네트워크 불안정']],
    checks: [
      { k: 'where', ask: '502는 누가 만들었나?', cmd: 'grep -c " 502 " /var/log/app/access.log   /   로드밸런서 로그의 502',
        out: `0

target_status=-  elb_status=502  target_processing_time=-1
error_reason=TargetConnectionClosed`,
        say: '앱은 그 요청을 본 적이 없습니다. 로드밸런서가 요청을 보내려는 순간 연결이 이미 닫혀 있었습니다.', kill: ['bug'] },
      { k: 'change', ask: '앱이 재시작했거나 바빴는가?', cmd: 'systemctl show orders-api -p ActiveEnterTimestamp; uptime',
        out: `ActiveEnterTimestamp=12일 전
load average: 0.84, 0.91, 0.88     (코어 4개)`,
        say: '12일째 떠 있고 한가합니다.', kill: ['restart', 'load'] },
      { k: 'scope', ask: '502가 난 요청의 공통점은?', cmd: '로드밸런서 로그: 502 직전 같은 연결의 마지막 사용 시각',
        out: `502 요청 #1   이전 요청 뒤  5.0 초 쉼
502 요청 #2   이전 요청 뒤  5.1 초 쉼
502 요청 #3   이전 요청 뒤  5.4 초 쉼
(5초보다 짧게 쉰 연결에서는 0건)`,
        say: '쉰 시간이 모두 5초 바로 언저리입니다. 어느 한쪽이 5초에 연결을 닫고, 바로 그 순간에 요청이 겹친 것으로 보입니다. 숫자 5가 단서입니다.' },
      { k: 'confirm', ask: '양쪽은 연결을 얼마나 열어 두는가?', cmd: '로드밸런서: idle_timeout   /   앱: server.keepAliveTimeout',
        out: `로드밸런서   60 초
앱 서버       5 초`,
        say: '앱은 5초 쉰 연결을 닫는데, 로드밸런서는 60초까지 쓸 수 있다고 보고 계속 재사용합니다. 앱이 닫는 바로 그 순간에 로드밸런서가 요청을 보내면, 닫힘 통지와 요청이 엇갈려 502가 됩니다.', hit: 'keep', kill: ['net'] },
    ],
    cause: '앱 서버의 유휴 연결 유지 시간이 로드밸런서보다 짧아, 로드밸런서가 이미 닫힌 연결로 요청을 보냅니다.',
    fix: { label: '앱의 유지 시간을 로드밸런서보다 길게', cmd: 'server.keepAliveTimeout = 65_000   // 로드밸런서 60초보다 길게\nserver.headersTimeout   = 66_000', say: '연결은 항상 앞쪽(로드밸런서)이 먼저 닫도록 뒤쪽의 시간을 더 길게 잡습니다.' },
    lesson: '앱 로그에 없는 502는 로드밸런서와 앱 사이의 연결 문제입니다. 양쪽의 유휴 시간 설정을 비교합니다.',
  },
  {
    id: 'session', chn: 9, ch: '9장', title: '로그인이 자꾸 풀린다',
    alert: '로그인한 뒤 페이지를 옮기면 가끔 로그인 화면으로 튕깁니다. 서버를 2대에서 3대로 늘리고 로드밸런서를 바꾼 뒤부터입니다.',
    translate: 'HTTP는 앞 요청을 기억하지 못합니다. "로그인됨"은 어딘가에 저장된 기록입니다. 가끔 풀린다면 기록한 곳과 확인한 곳이 다른 것입니다.',
    bad: { err: 24 }, nodes: { app: 'bad' },
    routes: [['user', 'lb', 'app', 'db']], drop: { node: 'app', p: 0.4 },
    cands: [['cookie', '쿠키가 전송되지 않음'], ['expire', '만료 시간이 너무 짧음'], ['mem', '세션이 서버마다 따로 저장됨'], ['redis', '세션 저장소 장애'], ['clock', '서버 시계 불일치']],
    checks: [
      { k: 'change', ask: '무엇이 바뀌었나?', cmd: '변경 기록 검색',
        out: `어제 16:00  앱 서버 2대 → 3대
어제 16:20  로드밸런서 교체 (고정 연결 옵션 없음)`,
        say: '예전 로드밸런서는 같은 사용자를 같은 서버로 보냈을 수 있습니다. 그 가정이 깨졌는지 봅니다.' },
      { k: 'scope', ask: '같은 쿠키로 여러 번 요청하면?', cmd: 'for i in 1 2 3 4 5 6; do curl -s -o /dev/null -w "%{http_code} " -b "sid=7f3a" https://www.example.com/me; done',
        out: `200 401 401 200 401 401`,
        say: '쿠키는 매번 똑같이 갔습니다. 그런데 답이 갈립니다. 쿠키나 만료의 문제가 아닙니다. 세 번에 한 번만 성공한다는 점도 단서입니다.', kill: ['cookie', 'expire'] },
      { k: 'where', ask: '어느 서버가 성공시키는가?', cmd: '같은 요청의 응답 헤더 X-Served-By',
        out: `app-1  → 200
app-2  → 401
app-3  → 401`,
        say: '로그인을 처리한 app-1만 이 사용자를 압니다.' },
      { k: 'confirm', ask: '세션은 어디에 저장되나?', cmd: 'grep -n -A2 "session" config/app.yml',
        out: `14: session:
15:   store: memory
16:   ttl: 14d`,
        say: '세션이 각 서버 프로세스의 메모리에 있습니다. 다른 서버는 그 기록을 볼 수 없습니다.', hit: 'mem', kill: ['redis', 'clock'] },
    ],
    cause: '세션을 서버 메모리에 저장하고 있어, 로그인한 서버가 아닌 다른 서버로 간 요청은 로그인하지 않은 것으로 처리됩니다.',
    fix: { label: '세션을 공용 저장소(Redis)로 이동', cmd: 'session:\n  store: redis\n  url: redis://session.internal:6379', say: '서버가 상태를 갖지 않게 하면 어느 서버로 가도 같은 답이 나옵니다. 서버를 늘리고 줄이는 일도 자유로워집니다. 단, 전환 배포 때 서버 메모리에 있던 기존 세션은 옮겨지지 않아 모든 사용자가 한 번 다시 로그인해야 하므로 한가한 시간에 진행하고 미리 알립니다.' },
    lesson: '서버를 늘린 뒤 1/N만 성공하면 서버 안에 저장된 상태를 의심합니다.',
  },
  {
    id: 'pending', chn: 15, ch: '15장', title: '오토스케일이 켜져 있는데 늘지 않는다',
    alert: '트래픽이 두 배가 됐고 CPU가 95%입니다. 오토스케일은 켜져 있는데 10분째 느립니다.',
    translate: '"늘려라"와 "늘어났다" 사이에는 단계가 있습니다. 파드 생성, 노드에 배치, 이미지 받기, 시작, 준비 완료. 어느 단계에서 멈췄는지 찾습니다.',
    bad: { cpu: 96, lat: 1900, err: 6 }, nodes: { app: 'bad' },
    routes: [['user', 'lb', 'app', 'db']], slow: { edge: 'lb-app', f: 0.15 },
    cands: [['hpa', '오토스케일이 동작하지 않음'], ['sched', '노드에 자리가 없음'], ['image', '이미지를 받지 못함'], ['crash', '시작하다 죽음'], ['ready', '준비 검사 실패']],
    checks: [
      { k: 'what', ask: '오토스케일은 늘리라고 했는가?', cmd: 'kubectl get hpa orders-api',
        out: `NAME        TARGETS    MINPODS  MAXPODS  REPLICAS
orders-api  96%/60%    10       30       20`,
        say: '목표 60%를 넘어서 20개로 늘리라고 이미 요청했습니다. 오토스케일은 제 일을 했습니다.', kill: ['hpa'] },
      { k: 'where', ask: '파드들은 어느 단계에 있나?', cmd: 'kubectl get pods -l app=orders-api --no-headers | awk \'{print $3}\' | sort | uniq -c',
        out: `10 Running
10 Pending`,
        say: '새 파드 10개가 Pending입니다. 노드에 배치되지 못해 이미지 받기나 시작 단계까지 가지도 못했습니다.', kill: ['image', 'crash', 'ready'] },
      { k: 'confirm', ask: '왜 배치되지 못하나?', cmd: 'kubectl describe pod orders-api-x7k2 | tail -2',
        out: `Warning  FailedScheduling  0/5 nodes are available:
         5 Insufficient cpu.`,
        say: '노드 다섯 대 모두 CPU 요청량을 받아 줄 자리가 없습니다.', hit: 'sched' },
      { k: 'confirm', ask: '노드는 왜 늘지 않나?', cmd: 'kubectl -n kube-system logs deploy/cluster-autoscaler | tail -1',
        out: `Skipping node group ng-app: max size reached (5/5)`,
        say: '노드 그룹의 최대치가 5로 묶여 있습니다. 파드의 상한만 올리고 노드의 상한은 그대로 둔 것입니다.' },
    ],
    cause: '파드는 30개까지 늘 수 있게 해 두었지만 노드 그룹 최대치가 5대라, 새 파드가 올라갈 노드가 없습니다.',
    fix: { label: '노드 그룹 최대치 상향', cmd: 'aws eks update-nodegroup-config --cluster-name prod --nodegroup-name ng-app --scaling-config minSize=5,maxSize=15,desiredSize=10', say: '파드 상한과 노드 상한은 함께 계산합니다. 부하 테스트로 실제로 끝까지 늘어나는지 확인해 둡니다.' },
    lesson: '늘지 않으면 파드 상태를 셉니다. Pending이면 describe의 FailedScheduling 이유를 봅니다.',
  },
  {
    id: 'hidden', chn: 17, ch: '17장', title: '대시보드는 초록인데 고객이 화가 났다',
    alert: '주요 고객사 한 곳이 "하루 종일 느리다"고 항의합니다. 대시보드의 평균 응답 시간은 130ms이고 알림은 울리지 않았습니다.',
    translate: '평균은 다수의 정상 속에 소수의 고통을 묻습니다. 지표가 정상인데 불만이 있다면 지표가 틀린 것이 아니라 너무 뭉쳐 있는 것입니다. 쪼개서 봅니다.',
    bad: { lat: 2600 }, nodes: { db: 'warn' },
    routes: [['user', 'lb', 'app', 'db'], ['user', 'lb', 'app', 'cache']], slow: { edge: 'app-db', f: 0.45 },
    cands: [['cust', '고객사 쪽 네트워크'], ['all', '전체 서비스 저하'], ['tenant', '그 고객의 데이터에서만 느린 쿼리'], ['region', '특정 지역 장애'], ['app', '앱 서버 자원 부족']],
    checks: [
      { k: 'what', ask: '평균 말고 분포는 어떤가?', cmd: '대시보드: 응답 시간 분위수',
        out: `평균      130 ms
p50        95 ms
p99     2,600 ms
p99.9   8,100 ms`,
        say: '대부분은 빠르고 1%가 아주 느립니다. 평균만 보는 알림은 이것을 잡지 못합니다. 전체 저하는 아닙니다.', kill: ['all'] },
      { k: 'scope', ask: '그 1%는 누구인가?', cmd: '대시보드: 고객사별 p99',
        out: `A사      9,400 ms   (전체 요청의 1.2 %)
그 밖       180 ms
지역별, 서버별로는 고르게 분포`,
        say: '느린 요청이 한 고객사에 몰려 있습니다. 지역이나 서버를 가리지 않습니다.', kill: ['region', 'app'] },
      { k: 'where', ask: 'A사의 요청은 어디서 시간을 쓰나?', cmd: 'A사 요청의 트레이스와 다른 고객 요청의 트레이스 비교',
        out: `A사     db.query  4,710 ms   읽은 행 1,900,000
B사     db.query     14 ms   읽은 행     2,100`,
        say: '같은 쿼리인데 A사는 데이터가 900배 많습니다. 서버 안에서 시간이 갑니다. 고객 쪽 네트워크가 아닙니다.', hit: 'tenant', kill: ['cust'] },
    ],
    cause: '데이터가 유난히 많은 고객에게서만 느린 쿼리가 있고, 평균 기반 알림과 대시보드는 이를 드러내지 못했습니다.',
    fix: { label: '쿼리를 고치고 지표를 쪼갠다', cmd: '쿼리: 페이지 나누기 + (tenant_id, created_at) 인덱스\n알림: 평균 대신 p99, 고객사별 SLO 대시보드', say: '쿼리를 고치는 것은 절반입니다. 나머지 절반은 다음에 사용자보다 먼저 알 수 있도록 지표와 알림을 바꾸는 일입니다.' },
    lesson: '지표는 정상인데 불만이 있으면 평균을 버리고 분위수와 고객별, 경로별로 쪼갭니다.',
  },
  {
    id: 'stuffing', chn: 18, ch: '18장', title: '새벽에 로그인 실패가 폭증한다',
    alert: '03시부터 로그인 API 요청이 평소의 20배입니다. 그중 97%가 실패하고 DB CPU가 올라갑니다.',
    translate: '실패가 대부분인 요청이 폭증한다면 사용자가 아니라 누군가 문을 두드리는 것입니다. 무엇을 노리는지, 어디서 오는지, 얼마나 성공했는지를 차례로 봅니다.',
    bad: { lat: 900, cpu: 82, dbcpu: 86, pool: 70 }, nodes: { app: 'warn' }, spawn: 3.2,
    routes: [['user', 'lb', 'app', 'db']],
    cands: [['bug', '로그인 기능 버그'], ['release', '앱 업데이트로 인한 재로그인'], ['stuff', '유출된 계정 목록 대입 공격'], ['ddos', '서비스 마비 공격'], ['bot', '우리 모니터링 봇']],
    checks: [
      { k: 'what', ask: '시도는 어떤 모양인가?', cmd: '로그인 로그 집계 (03:00~03:30)',
        out: `성공   3 %     실패  97 %     (평소 실패 8 %)
시도한 계정 수      412,000
계정당 시도 횟수    1 ~ 2 회`,
        say: '한 계정을 여러 번 두드리는 것이 아니라 수십만 계정을 한두 번씩 두드립니다. 다른 곳에서 유출된 아이디와 비밀번호 목록을 넣어 보는 모습입니다. 버그나 재로그인이라면 성공률이 높아야 합니다.', kill: ['bug', 'release'] },
      { k: 'scope', ask: '어디서 오는가?', cmd: '출발지와 User-Agent 집계',
        out: `출발지 IP      18,200 개  (IP당 40회 이하)
User-Agent     python-requests/2.31  99 %
국가           평소와 다른 40여 개국`,
        say: 'IP당 횟수를 낮게 유지해 단순한 IP 한도를 피합니다. 서버를 마비시키려는 양은 아니고, 우리 봇도 아닙니다.', kill: ['ddos', 'bot'] },
      { k: 'confirm', ask: '성공한 3%는 무엇인가?', cmd: '성공한 로그인 중 평소와 다른 국가·기기',
        out: `12,300 계정   처음 보는 국가와 기기에서 로그인 성공
이후 행동     포인트 조회, 배송지 조회`,
        say: '1만 2천여 계정이 실제로 뚫렸습니다. 다른 서비스와 같은 비밀번호를 쓰던 계정입니다.', hit: 'stuff' },
    ],
    cause: '다른 서비스에서 유출된 계정 목록을 자동으로 대입하는 공격이고, 로그인 경로에 봇 탐지와 기기 단위 한도, 유출 비밀번호 대조가 없었습니다.',
    fix: { label: '차단하고, 뚫린 계정을 보호', cmd: '1. WAF: 로그인 경로에 봇 차단과 기기 지문 기준 한도\n2. 뚫린 12,300 계정: 세션 전부 무효화, 비밀번호 재설정 강제, 본인에게 통지\n3. 로그인: 유출된 비밀번호 대조, 새 기기는 추가 인증', say: '막는 것과 함께 이미 뚫린 계정을 처리해야 합니다. 개인정보가 조회됐다면 법에 따른 신고와 통지 절차도 확인합니다.' },
    lesson: '실패율이 높은 로그인 폭증은 계정 대입입니다. 계정당 시도 횟수와 성공한 로그인의 출처를 봅니다.',
  },
  {
    id: 'failover', chn: 19, ch: '19장', title: 'DB 주 서버가 죽었다',
    alert: '주문, 가입 같은 쓰기 요청이 전부 실패합니다. 조회는 됩니다.',
    translate: '읽기는 되고 쓰기만 안 된다면 쓰기를 받는 단 하나의 곳, 주 서버가 문제입니다. 이제 질문은 원인이 아니라 복구입니다. 몇 분 안에 되살리고(RTO), 데이터를 얼마나 잃는가(RPO).',
    bad: { err: 46, lat: 650 }, nodes: { db: 'bad' },
    routes: [['user', 'lb', 'app', 'db']], drop: { node: 'app', p: 0.46 },
    cands: [['disk', 'DB 디스크 가득 참'], ['lock', '락에 걸림'], ['primary', '주 서버가 내려감'], ['net', '앱과 DB 사이 네트워크'], ['app', '앱 버그']],
    checks: [
      { k: 'scope', ask: '무엇이 실패하는가?', cmd: '대시보드: 읽기와 쓰기의 오류율',
        out: `읽기 (복제본으로)      0.1 %
쓰기 (주 서버로)     100.0 %`,
        say: '복제본으로 가는 읽기는 정상입니다. 앱과 네트워크는 살아 있습니다.', kill: ['app', 'net'] },
      { k: 'what', ask: '주 서버는 응답하는가?', cmd: 'pg_isready -h db-primary   /   pg_isready -h db-replica',
        out: `db-primary:5432 - no response

db-replica:5432 - accepting connections`,
        say: '주 서버가 아예 응답하지 않습니다. 락이라면 연결은 받고, 디스크가 찼을 때도 대개 연결은 받은 채 쓰기에서 오류를 냅니다. 다만 내 자리에서만 안 닿는 것일 수 있으므로 승격 전에 클라우드 콘솔 등 다른 경로로도 정말 죽었는지 확인합니다.', hit: 'primary', kill: ['disk', 'lock'] },
      { k: 'confirm', ask: '복제본은 얼마나 따라왔나?', cmd: '모니터링 기록: 주 서버가 죽기 직전의 복제 지연 (pg_stat_replication.replay_lag)',
        out: `      lag
----------------
 00:00:02.1`,
        say: '복제본은 2초 뒤처져 있습니다. 지금 승격하면 마지막 2초의 쓰기를 잃을 수 있습니다. 이것이 이번 복구에서 잃을 수 있는 양이고, 목표인 RPO와 비교할 값입니다. 주 서버가 죽은 뒤 복제본에서 재는 지연은 장애 시간만큼 계속 커지므로 죽기 직전에 기록된 값을 봅니다.' },
      { k: 'confirm', ask: '자동으로 넘어가지 않은 이유는?', cmd: '장애 조치 설정 확인',
        out: `automatic_failover: off
마지막 장애 조치 훈련: 기록 없음`,
        say: '자동 장애 조치가 꺼져 있고 연습한 적도 없습니다. 지금은 손으로 넘깁니다.' },
    ],
    cause: '주 서버가 내려갔고 자동 장애 조치가 없어 쓰기가 멈췄습니다.',
    fix: { label: '복제본을 주 서버로 승격', cmd: 'db-replica$ pg_ctl promote\n앱 설정: DB_WRITE_HOST=db-replica 로 전환 후 재시작', say: '승격한 뒤 쓰기 주소를 바꿉니다. 옛 주 서버는 되살아나도 바로 붙이지 않습니다. 두 곳이 동시에 쓰기를 받으면 데이터가 갈라집니다. 이후 자동 장애 조치를 켜고 분기마다 훈련합니다.' },
    lesson: '쓰기만 실패하면 주 서버를 봅니다. 승격 전에 복제 지연으로 잃을 양을 확인합니다.',
  },
  {
    id: 'search', chn: 21, ch: '21장', title: '방금 등록한 상품이 검색되지 않는다',
    alert: '판매자 문의입니다. 두 시간 전에 등록한 상품이 검색에 나오지 않습니다. 상품 주소로 직접 들어가면 잘 열립니다.',
    translate: '상세는 열리고 검색만 안 된다면 원본(DB)에는 있고 사본(검색 색인)에는 없는 것입니다. 원본에서 사본으로 옮기는 길 어딘가가 막혔습니다.',
    bad: { queue: 31400 }, nodes: { queue: 'bad' },
    routes: [['user', 'lb', 'app', 'queue'], ['user', 'lb', 'app', 'db']], slow: { edge: 'app-queue', f: 0.5 },
    cands: [['db', 'DB에 저장되지 않음'], ['es', '검색 엔진 장애'], ['pipe', '색인 동기화가 멈춤'], ['cache', '검색 결과 캐시'], ['ana', '형태소 분석 문제']],
    checks: [
      { k: 'where', ask: '원본에는 있는가?', cmd: 'SELECT id, name, created_at FROM products WHERE id = 88121;',
        out: `  id   |     name      |  created_at
-------+---------------+--------------
 88121 | 방수 등산화   | 2시간 5분 전`,
        say: 'DB에는 있습니다.', kill: ['db'] },
      { k: 'where', ask: '사본에는 있는가?', cmd: 'curl -s search.internal:9200/products/_doc/88121   /   _cluster/health',
        out: `{"_id":"88121","found":false}

{"status":"green","number_of_nodes":3}`,
        say: '검색 엔진은 건강한데 그 문서가 아예 없습니다. 문서가 없으니 캐시나 분석기의 문제도 아닙니다.', kill: ['es', 'cache', 'ana'] },
      { k: 'confirm', ask: '옮기는 길은 흐르고 있는가?', cmd: 'kafka-consumer-groups --bootstrap-server kafka:9092 --describe --group search-indexer',
        out: `TOPIC            LAG     CONSUMER
product-changes  31,402  (활성 컨슈머 없음)
마지막 커밋: 2시간 7분 전`,
        say: '변경 3만 건이 색인을 기다리며 쌓여 있고, 꺼내 가는 프로세스가 두 시간 전부터 없습니다.', hit: 'pipe' },
      { k: 'what', ask: '색인기는 왜 멈췄나?', cmd: 'kubectl logs deploy/search-indexer --previous | tail -2',
        out: `mapper_parsing_exception: failed to parse field [price]
  of type [long] in document 88019: "가격문의"`,
        say: '가격 자리에 글자가 들어온 문서 하나에서 죽고, 다시 뜨면 같은 문서에서 또 죽습니다. 13장의 독 메시지와 같은 모양입니다.' },
    ],
    cause: '색인기가 형식이 잘못된 문서 하나에서 반복해 죽어, 그 뒤의 모든 변경이 검색에 반영되지 않았습니다.',
    fix: { label: '잘못된 문서를 따로 빼고 색인 재개', cmd: '색인기: 파싱 실패 문서는 DLQ 토픽으로 보내고 계속 진행\n알림: 컨슈머 LAG 5분 이상 증가 시 호출', say: '사본은 언제든 밀릴 수 있습니다. 밀린 정도(LAG)를 지표로 두고, 색인이 깨지면 DB에서 다시 만들 수 있게 해 둡니다.' },
    lesson: '원본에는 있고 사본에 없으면 둘 사이 파이프라인의 지연을 봅니다.',
  },
  {
    id: 'cost', chn: 22, ch: '22장', title: '요금이 하루 만에 세 배가 됐다',
    alert: '예산 알림이 왔습니다. 오늘 예상 요금이 평소의 세 배입니다. 서비스는 정상으로 보입니다.',
    translate: '요금은 사용량의 그림자입니다. 장애와 똑같이 묻습니다. 어느 서비스의, 어떤 사용량이, 언제부터 늘었고, 그때 무엇이 바뀌었나.',
    bad: { queue: 46000, cpu: 64 }, nodes: { queue: 'bad' }, spawn: 2.4,
    routes: [['user', 'lb', 'app', 'queue'], ['user', 'lb', 'app', 'queue'], ['user', 'lb', 'app', 'db']],
    cands: [['traffic', '실제 사용자 증가'], ['leak', '유출된 키로 누군가 서버를 띄움'], ['loop', '함수가 자신을 다시 부르는 무한 루프'], ['store', '저장 용량 급증'], ['xfer', '데이터 전송량 급증']],
    checks: [
      { k: 'where', ask: '어느 서비스의 요금이 늘었나?', cmd: '비용 탐색기: 서비스별 전일 대비',
        out: `함수 실행 (Lambda)      + 2,900 %
객체 스토리지 요청 수   + 2,400 %
서버 (EC2)              +     0 %
저장 용량, 전송량       +     1 %`,
        say: '서버 대수는 그대로이므로 누군가 서버를 띄운 것은 아닙니다. 저장 용량과 전송량도 아닙니다. 함수 실행과 스토리지 요청이 함께 폭증했습니다.', kill: ['leak', 'store', 'xfer'] },
      { k: 'what', ask: '사용자가 늘었는가?', cmd: '대시보드: 사용자 요청 수',
        out: `어제  1,180 RPS
오늘  1,204 RPS`,
        say: '사용자 트래픽은 그대로입니다. 사람이 아니라 시스템이 스스로 만든 사용량입니다.', kill: ['traffic'] },
      { k: 'change', ask: '언제부터이고, 그때 무엇이 바뀌었나?', cmd: '비용 그래프의 꺾인 시각과 변경 기록',
        out: `어제 17:10부터 급증
어제 17:08 배포: 썸네일 함수가 결과를 "원본과 같은 버킷"에 저장하도록 변경`,
        say: '이 함수는 버킷에 파일이 올라오면 실행됩니다. 결과를 같은 버킷에 쓰면 그 결과가 다시 함수를 깨웁니다.' },
      { k: 'confirm', ask: '함수는 무엇을 처리하고 있나?', cmd: '함수 로그의 최근 입력 키',
        out: `thumb-thumb-thumb-thumb-thumb-cat.jpg
thumb-thumb-thumb-thumb-thumb-thumb-cat.jpg
분당 호출 수: 412,000`,
        say: '자기가 만든 썸네일의 썸네일을 끝없이 만들고 있습니다.', hit: 'loop' },
    ],
    cause: '함수가 결과를 자신을 깨우는 버킷에 저장해 무한히 다시 실행되고 있습니다.',
    fix: { label: '함수를 즉시 멈추고 출력 위치 분리', cmd: 'aws lambda put-function-concurrency --function-name thumbnail --reserved-concurrent-executions 0\n# 이후: 출력은 별도 버킷으로, 트리거에는 접두사 필터', say: '먼저 동시 실행 수를 0으로 내려 출혈을 멈춥니다. AWS는 Lambda와 S3 사이의 재귀 호출을 약 16회에서 자동으로 끊는 재귀 루프 감지를 기본 제공하지만, 이 기능을 꺼 두었거나 감지가 지원되지 않는 서비스를 거치는 루프는 이렇게 끝없이 돕니다. 그래서 출력 위치를 분리하는 설계가 근본 대책입니다. 예산 알림이 없었다면 월말 청구서에서야 알았을 것입니다.' },
    lesson: '요금 급증도 네 질문으로 좁힙니다. 사용자는 그대로인데 사용량만 늘면 시스템이 만든 루프를 의심합니다.',
  },
  // ---------------- 프론트엔드 ----------------
  {
    id: 'longtask', chn: 24, ch: '24장', map: 'front', title: '버튼을 눌러도 반 초 늦게 반응한다',
    alert: '"필터 버튼이 먹통 같아요"라는 문의가 옵니다. INP가 620ms입니다. API는 빠릅니다.',
    translate: '브라우저에서 화면을 그리고 클릭을 처리하는 메인 스레드는 하나뿐입니다. 반응이 늦다는 것은 눌린 순간 메인 스레드가 다른 일을 하고 있다는 뜻입니다.',
    bad: { inp: 620, long: 540 }, nodes: { br: 'bad' },
    routes: [['user', 'br', 'api', 'db'], ['user', 'br', 'cdn']], slow: { edge: 'user-br', f: 0.12 },
    cands: [['api', 'API가 느림'], ['net', '네트워크가 느림'], ['js', '긴 자바스크립트 작업'], ['dom', '다시 그리는 범위가 큼'], ['dev', '사용자 기기 고장']],
    checks: [
      { k: 'where', ask: '서버를 기다리는가?', cmd: '개발자 도구 Network 탭: 필터 클릭 시 요청',
        out: `GET /api/products?color=black    200    85 ms`,
        say: '응답은 85ms 만에 옵니다. 서버와 네트워크는 아닙니다. 시간은 브라우저 안에서 갑니다.', kill: ['api', 'net'] },
      { k: 'what', ask: '메인 스레드는 그동안 무엇을 했나?', cmd: '개발자 도구 Performance 탭 (CPU 4배 느리게 하고 클릭을 기록)',
        out: `Task  544 ms   ← 긴 작업 (50ms 초과)
 ├─ onFilterClick           12 ms
 ├─ sortAndFormat          471 ms   (스크립트)
 ├─ Recalculate Style       19 ms
 └─ Layout                  22 ms`,
        say: '한 덩어리 작업이 544ms이고 그중 471ms가 함수 하나입니다. 그리는 일은 41ms뿐입니다.', hit: 'js', kill: ['dom'] },
      { k: 'confirm', ask: '그 함수는 무엇을 하는가?', cmd: 'src/list/sortAndFormat.js',
        out: `items.map((it) => ({
  ...it,
  price: new Intl.NumberFormat('ko-KR', {style:'currency',
         currency:'KRW'}).format(it.price),
}))   // items 5,000개`,
        say: '항목 5,000개마다 숫자 포매터를 새로 만듭니다. 포매터 생성은 비싼 일입니다.' },
      { k: 'scope', ask: '누가 가장 느린가?', cmd: '실사용자 측정: 기기 등급별 INP (p75)',
        out: `고사양      180 ms
중간        410 ms
보급형      890 ms`,
        say: '개발자의 노트북에서는 티가 나지 않고, 보급형 휴대폰에서 크게 드러납니다. 기기 고장이 아니라 기기의 차이입니다.', kill: ['dev'] },
    ],
    cause: '필터를 누를 때마다 5,000개 항목에 포매터를 새로 만들어 메인 스레드를 0.5초 동안 붙잡습니다.',
    fix: { label: '포매터를 재사용하고 보이는 만큼만 처리', cmd: 'const fmt = new Intl.NumberFormat(\'ko-KR\', { style: \'currency\', currency: \'KRW\' });  // 한 번만\n// 목록은 화면에 보이는 50줄만 렌더 (가상 스크롤)', say: '같은 일을 반복하지 않게 하고, 화면에 보이지 않는 것은 계산하지 않습니다. 그래도 길면 작업을 쪼개 중간에 브라우저에 차례를 돌려줍니다.' },
    lesson: '서버가 빠른데 반응이 늦으면 Performance 탭에서 50ms 넘는 작업을 찾습니다.',
  },
  {
    id: 'cdnleak', chn: 25, ch: '25장', map: 'front', title: '다른 사람의 이름이 보인다',
    alert: '긴급 신고입니다. "마이페이지에 모르는 사람의 이름과 주소가 떠요."',
    translate: '사용자마다 달라야 할 응답이 같아졌다면 어딘가에서 응답을 재사용한 것입니다. 요청 경로의 캐시를 전부 꼽습니다: 브라우저, CDN, 서버 안의 캐시.',
    bad: { hit: 99, ttfb: 40 }, nodes: { cdn: 'bad' },
    routes: [['user', 'br', 'cdn']], drop: { node: 'cdn', p: 0.6 },
    cands: [['sess', '세션이 섞이는 서버 버그'], ['sql', '쿼리 조건 버그'], ['cdn', '개인화된 HTML이 CDN에 캐시됨'], ['brw', '브라우저 캐시'], ['srv', '서버 안의 캐시']],
    checks: [
      { k: 'change', ask: '무엇이 바뀌었나?', cmd: '변경 기록 검색',
        out: `어제 18:30 배포: "SSR 응답 속도 개선"
  모든 페이지 응답에 Cache-Control: public, s-maxage=300 적용`,
        say: '"모든 페이지"가 눈에 띕니다. 마이페이지처럼 사람마다 다른 페이지도 포함됐는지 봅니다.' },
      { k: 'where', ask: '로그인하지 않고 마이페이지를 요청하면?', cmd: 'curl -s -D- https://www.example.com/mypage | grep -i -E "^HTTP|cache-control|x-cache|^age|<h1"',
        out: `HTTP/2 200
cache-control: public, s-maxage=300
x-cache: HIT
age: 212
<h1>김OO 님의 마이페이지</h1>`,
        say: '쿠키 없이 요청했는데 누군가의 마이페이지가 옵니다. x-cache: HIT이므로 CDN이 212초 전에 저장한 남의 응답입니다. 다른 기기에서도 재현되니 브라우저 캐시가 아닙니다.', hit: 'cdn', kill: ['brw'] },
      { k: 'confirm', ask: '원본 서버는 올바르게 답하는가?', cmd: 'curl -s -H "Cookie: sid=A" origin.internal/mypage | grep "<h1"\ncurl -s -H "Cookie: sid=B" origin.internal/mypage | grep "<h1"',
        out: `<h1>A 님의 마이페이지</h1>

<h1>B 님의 마이페이지</h1>`,
        say: 'CDN을 거치지 않으면 각자의 페이지가 나옵니다. 서버의 세션, 쿼리, 내부 캐시는 정상입니다.', kill: ['sess', 'sql', 'srv'] },
    ],
    cause: '개인화된 페이지에 public 캐시 헤더가 붙어, CDN이 한 사용자의 페이지를 저장해 다른 사용자에게 내보냈습니다.',
    fix: { label: 'CDN 캐시를 비우고 개인 페이지는 저장 금지', cmd: '1. 어제 배포 롤백 또는 CDN에서 개인 경로 캐시 우회 (다시 저장되는 것부터 차단)\n2. CDN 전체 무효화\n3. /mypage, /orders, /cart:  Cache-Control: private, no-store\n4. 배포 검사: 로그인 응답에 public 헤더가 있으면 실패', say: '먼저 새는 것을 막습니다. 그다음 누구의 정보가 누구에게 보였는지 CDN 로그로 범위를 확인합니다. 개인정보 노출이므로 법에 따른 신고와 통지 절차를 확인합니다.' },
    lesson: '남의 데이터가 보이면 경로의 캐시를 의심합니다. curl로 x-cache와 age 헤더를 봅니다.',
  },
  {
    id: 'bundle', chn: 26, ch: '26장', map: 'front', title: '첫 화면이 뜨는 데 6초가 걸린다',
    alert: '모바일에서 첫 화면이 6초 가까이 걸립니다(LCP 5.8초). 서버 응답은 빠릅니다(TTFB 180ms).',
    translate: '서버가 빨랐다면 시간은 HTML이 도착한 뒤 브라우저에서 갑니다. 순서는 받기(크기), 해석과 실행, 그리기입니다. 어느 단계가 긴지 나눕니다.',
    bad: { lcp: 5800, js: 1240, long: 380 }, nodes: { br: 'warn', cdn: 'warn' },
    routes: [['user', 'br', 'cdn'], ['user', 'br', 'cdn'], ['user', 'br', 'api', 'db']], slow: { edge: 'br-cdn', f: 0.12 },
    cands: [['srv', '서버 응답이 느림'], ['img', '이미지가 큼'], ['js', '자바스크립트 번들이 큼'], ['font', '글꼴 로딩'], ['third', '서드파티 스크립트']],
    checks: [
      { k: 'where', ask: '6초는 어디에 쓰이나?', cmd: '개발자 도구 Performance 탭 (느린 4G, 보급형 기기 설정)',
        out: `서버 응답 (TTFB)              180 ms
JS 다운로드                 2,300 ms
JS 해석과 실행              1,800 ms
이미지와 글꼴                 620 ms
스타일 계산과 그리기          900 ms
첫 화면 그리기까지 합계     5,800 ms`,
        say: '4.1초가 자바스크립트를 받고 실행하는 데 쓰입니다.', kill: ['srv', 'img', 'font'] },
      { k: 'what', ask: '무엇을 그렇게 많이 받나?', cmd: '개발자 도구 Network 탭 (JS만, 전송 크기순)',
        out: `index-3fa9.js        1.24 MB
analytics.js           38 kB   (서드파티)
chat-widget.js         22 kB   (서드파티)`,
        say: '우리 번들 하나가 1.24MB입니다. 서드파티는 작습니다.', kill: ['third'] },
      { k: 'confirm', ask: '번들 안에 무엇이 들어 있나?', cmd: 'npx vite-bundle-visualizer',
        out: `차트 라이브러리        410 kB   (관리자 화면에서만 사용)
moment + 모든 언어     290 kB
글 편집기              280 kB   (리뷰 작성 화면에서만 사용)
lodash 전체             70 kB   (함수 3개만 사용)
우리 코드              190 kB`,
        say: '첫 화면에 필요 없는 코드가 1MB를 넘습니다.', hit: 'js' },
    ],
    cause: '모든 화면의 코드와 통째로 가져온 라이브러리가 한 번들에 들어가, 첫 화면에서 1.24MB를 받아 실행합니다.',
    fix: { label: '화면 단위로 나누고 필요한 것만 가져오기', cmd: 'const Admin  = lazy(() => import(\'./pages/Admin\'));     // 차트는 관리자 화면에서만\nconst Editor = lazy(() => import(\'./Editor\'));          // 편집기는 쓸 때만\nimport debounce from \'lodash-es/debounce\';              // 필요한 함수만\n// CI: 첫 화면 JS 170 kB 초과 시 빌드 실패', say: '사용자가 가지 않을 화면의 코드를 미리 보내지 않습니다. moment는 쓰는 로케일만 남기거나 더 가벼운 날짜 라이브러리나 Intl로 바꿉니다. 번들 크기 예산을 CI에 걸어 다시 커지는 것을 막습니다.' },
    lesson: '서버가 빠른데 화면이 늦으면 구간을 나눕니다. JS가 길면 번들 분석 도구로 큰 덩어리를 찾습니다.',
  },
  {
    id: 'lcp', chn: 27, ch: '27장', map: 'front', title: '대표 이미지가 늦게 뜬다',
    alert: '상품 상세 페이지의 LCP가 4.3초입니다(p75, 목표 2.5초). 자바스크립트 번들은 작습니다.',
    translate: 'LCP는 네 구간의 합입니다. 서버 응답, 자원을 발견하기까지의 지연, 자원 다운로드, 그리기까지의 지연. 어느 구간이 긴지 먼저 봅니다.',
    bad: { lcp: 4300 }, nodes: { br: 'warn' },
    routes: [['user', 'br', 'cdn'], ['user', 'br', 'api', 'db']], slow: { edge: 'br-cdn', f: 0.3 },
    cands: [['ttfb', '서버 응답이 느림'], ['find', '이미지를 늦게 발견함'], ['size', '이미지 파일이 큼'], ['render', '렌더링을 막는 자원'], ['cdn', 'CDN이 캐시하지 못함']],
    checks: [
      { k: 'what', ask: '네 구간 중 어디가 긴가?', cmd: '실사용자 측정: LCP 구간 분해 (p75)',
        out: `서버 응답 (TTFB)        210 ms
자원 발견 지연        2,580 ms
자원 다운로드           920 ms
그리기 지연             590 ms`,
        say: '이미지를 받기 시작하기까지 2.6초를 흘려보냅니다. 서버 응답과 그리기는 짧습니다.', kill: ['ttfb', 'render'] },
      { k: 'where', ask: 'LCP 요소는 어떻게 들어가 있나?', cmd: '개발자 도구 Performance 탭의 LCP 요소와 Network 탭의 우선순위',
        out: `LCP 요소:  <img class="hero" loading="lazy" src="...hero.jpg">
삽입 방식:  자바스크립트가 상품 API 응답을 받은 뒤 삽입
요청 우선순위:  Low`,
        say: 'HTML에 이미지가 없어서 브라우저는 JS를 실행하고 API 응답을 받은 뒤에야 이미지의 존재를 압니다. 게다가 lazy라서 우선순위가 낮습니다.', hit: 'find' },
      { k: 'confirm', ask: '이미지 자체는 적당한가?', cmd: 'curl -sI https://cdn.example.com/p/1234/hero.jpg | grep -i -E "content-length|x-cache"',
        out: `content-length: 1153432      (1.1 MB, 2400×1600)
x-cache: HIT
화면에 표시되는 크기: 600×400`,
        say: 'CDN은 잘 캐시하고 있습니다. 다만 600px 자리에 2400px 원본을 보냅니다. 다운로드 920ms의 원인이고, 두 번째로 고칠 것입니다. 다만 가장 큰 구간은 발견이 늦은 2.6초입니다.', kill: ['cdn', 'size'] },
    ],
    cause: '대표 이미지를 자바스크립트가 늦게 삽입하고 lazy 속성까지 붙어, 브라우저가 가장 중요한 이미지를 가장 늦게 받습니다.',
    fix: { label: '이미지를 HTML에 넣고 우선순위 올리기', cmd: '<img src="/p/1234/hero-600.avif"\n     srcset="hero-600.avif 600w, hero-1200.avif 1200w" sizes="600px"\n     width="600" height="400" alt="..." fetchpriority="high">   <!-- loading="lazy" 제거 -->', say: '서버가 내려 주는 HTML에 이미지 태그를 직접 넣으면 브라우저가 HTML을 읽는 즉시 받기 시작합니다. 크기에 맞는 파일과 AVIF로 다운로드도 줄입니다.' },
    lesson: 'LCP는 네 구간으로 나눠 봅니다. 발견 지연이 길면 LCP 요소가 HTML에 있는지, lazy가 붙었는지 확인합니다.',
  },
  {
    id: 'race', chn: 28, ch: '28장', map: 'front', title: '검색 결과가 입력과 다르다',
    alert: '"\'운동화\'를 검색했는데 \'운동\'의 결과가 나와요." 개발자 자리에서는 재현되지 않습니다.',
    translate: '가끔 일어나고 재현이 안 된다면 타이밍의 문제입니다. 네트워크 요청은 보낸 순서대로 돌아오지 않습니다.',
    bad: { api: 1400 }, nodes: { br: 'bad' },
    routes: [['user', 'br', 'api', 'db']], slow: { edge: 'br-api', f: 0.35 },
    cands: [['api', '검색 API의 버그'], ['idx', '검색 색인 문제'], ['cache', '캐시된 옛 결과'], ['race', '응답이 뒤바뀐 순서로 도착'], ['ime', '한글 입력기 문제']],
    checks: [
      { k: 'where', ask: '서버는 올바르게 답하는가?', cmd: 'curl -s "https://api.example.com/search?q=운동화" | jq ".items[0:2] | map(.name)"',
        out: `[ "러닝 운동화 A", "워킹 운동화 B" ]`,
        say: '서버는 "운동화"에 대해 올바른 결과를 줍니다. API와 색인은 정상입니다.', kill: ['api', 'idx'] },
      { k: 'what', ask: '느린 네트워크에서는 어떤 일이 생기나?', cmd: '개발자 도구 Network 탭 (느린 3G로 설정하고 "운동화"를 입력)',
        out: `시작    요청             응답 도착
0.0 s   ?q=운동          1.9 s  ← 나중에 도착
0.4 s   ?q=운동화        0.9 s  ← 먼저 도착
화면: 0.9초에 "운동화" 결과 → 1.9초에 "운동" 결과로 바뀜`,
        say: '먼저 보낸 "운동" 요청이 더 늦게 돌아와 최신 결과를 덮어씁니다. 응답 헤더를 보면 캐시된 응답도 아닙니다.', hit: 'race', kill: ['cache'] },
      { k: 'confirm', ask: '코드는 응답 순서를 확인하는가?', cmd: 'src/search/useSearch.js',
        out: `useEffect(() => {
  fetch('/search?q=' + keyword)
    .then((r) => r.json())
    .then(setResults);        // 어느 요청의 응답인지 확인하지 않음
}, [keyword]);`,
        say: '도착한 응답을 무조건 화면에 넣습니다. 빠른 사내 네트워크에서는 순서가 뒤집힐 틈이 없어 재현되지 않았습니다. 입력기와는 무관합니다.', kill: ['ime'] },
    ],
    cause: '이전 검색 요청을 취소하지 않고 응답 순서도 확인하지 않아, 늦게 도착한 옛 응답이 최신 결과를 덮어씁니다.',
    fix: { label: '이전 요청을 취소한다', cmd: 'useEffect(() => {\n  const c = new AbortController();\n  fetch(\'/search?q=\' + keyword, { signal: c.signal })\n    .then((r) => r.json()).then(setResults).catch(() => {});\n  return () => c.abort();       // 입력이 바뀌면 이전 요청 취소\n}, [keyword]);', say: '새 요청을 보낼 때 이전 요청을 취소합니다. 입력을 300ms 모았다가 보내면 요청 수도 줄어듭니다. 데이터 페칭 라이브러리는 이 처리를 기본으로 해 줍니다.' },
    lesson: '가끔만 틀리면 타이밍입니다. 개발자 도구에서 네트워크를 느리게 하면 재현됩니다.',
  },
  {
    id: 'cors', chn: 29, ch: '29장', map: 'front', title: 'API가 브라우저에서만 실패한다',
    alert: '새 도메인 shop.example.com을 연 뒤 주문 버튼이 실패합니다. curl과 API 테스트 도구로는 성공합니다.',
    translate: 'curl은 되고 브라우저만 안 된다면 서버가 거절한 것이 아니라 브라우저가 막은 것입니다. 브라우저만 하는 검사를 꼽습니다: 동일 출처 정책(CORS), 혼합 콘텐츠, CSP.',
    bad: { jserr: 34 }, nodes: { api: 'warn', br: 'warn' },
    routes: [['user', 'br', 'api', 'db']], drop: { node: 'api', p: 0.85 },
    cands: [['srv', 'API 서버 장애'], ['auth', '인증 토큰 문제'], ['cors', 'API가 새 출처를 허용하지 않음'], ['csp', '페이지의 CSP가 막음'], ['net', '네트워크 문제']],
    checks: [
      { k: 'where', ask: '서버는 요청을 처리하는가?', cmd: 'curl -s -o /dev/null -w "%{http_code}\\n" -X POST https://api.example.com/v1/orders -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d @order.json',
        out: `201`,
        say: '같은 토큰, 같은 본문으로 주문이 만들어집니다. 서버, 인증, 네트워크는 정상입니다.', kill: ['srv', 'auth', 'net'] },
      { k: 'what', ask: '브라우저는 뭐라고 하는가?', cmd: '개발자 도구 Console',
        out: `Access to fetch at 'https://api.example.com/v1/orders'
from origin 'https://shop.example.com' has been blocked by CORS policy:
Response to preflight request doesn't pass access control check:
No 'Access-Control-Allow-Origin' header is present.`,
        say: '오류 문구가 CORS라고 말합니다. CSP 위반이라면 "Refused to connect ... Content Security Policy"라고 나옵니다.', kill: ['csp'] },
      { k: 'confirm', ask: '서버는 사전 요청에 어떻게 답하는가?', cmd: 'curl -si -X OPTIONS https://api.example.com/v1/orders -H "Origin: https://shop.example.com" -H "Access-Control-Request-Method: POST" | grep -i access-control\n(같은 요청을 Origin: https://www.example.com 으로)',
        out: `(결과 없음)

access-control-allow-origin: https://www.example.com
access-control-allow-methods: GET, POST, PUT, DELETE`,
        say: '옛 도메인에는 허용 헤더를 주고 새 도메인에는 주지 않습니다. 허용 목록에 새 출처가 빠졌습니다.', hit: 'cors' },
    ],
    cause: 'API 서버의 CORS 허용 목록에 새 도메인이 없어, 브라우저가 사전 요청 단계에서 호출을 막습니다.',
    fix: { label: '허용 목록에 새 출처 추가', cmd: 'cors:\n  allowed-origins:\n    - https://www.example.com\n    - https://shop.example.com      # 추가\n  allow-credentials: true           # 응답에 Vary: Origin 포함', say: '프론트엔드 코드로는 풀 수 없고 서버 응답 헤더로 풉니다. 요청의 Origin을 검사 없이 그대로 돌려주는 설정은 모든 사이트를 허용하는 것과 같으니 목록과 대조합니다.' },
    lesson: 'curl은 되고 브라우저만 안 되면 콘솔의 오류 문구를 읽고, OPTIONS 요청의 응답 헤더를 확인합니다.',
  },
  {
    id: 'syntax', chn: 31, ch: '31장', map: 'front', title: '테스트는 통과했는데 일부 사용자는 흰 화면',
    alert: '배포 뒤 흰 화면만 보는 세션이 4%입니다. E2E 테스트는 전부 통과했습니다.',
    translate: '테스트는 통과하고 일부 사용자만 실패한다면 테스트 환경과 그 사용자 환경의 차이가 원인입니다. 오류를 환경별로 쪼갭니다.',
    bad: { jserr: 4.2 }, nodes: { br: 'bad' },
    routes: [['user', 'br', 'cdn'], ['user', 'br', 'api', 'db']], drop: { node: 'br', p: 0.2, fade: true },
    cands: [['api', 'API 장애'], ['chunk', '파일을 받지 못함'], ['old', '구형 브라우저가 새 문법을 읽지 못함'], ['ext', '브라우저 확장 프로그램'], ['cdn', 'CDN 장애']],
    checks: [
      { k: 'scope', ask: '누구에게 일어나는가?', cmd: '오류 수집 도구: 브라우저별 분포',
        out: `iOS Safari 16.3 이하    98 %
Chrome, 최신 Safari      0 %
기타                     2 %`,
        say: '한 브라우저 계열에 몰려 있습니다. API나 CDN 장애, 확장 프로그램이라면 이렇게 갈리지 않습니다.', kill: ['api', 'cdn', 'ext'] },
      { k: 'what', ask: '어떤 오류인가?', cmd: '오류 수집 도구: 급증한 오류',
        out: `SyntaxError: Invalid regular expression:
             invalid group specifier name
  at index-8f2c.js:1
처음 나타난 릴리스: v58`,
        say: '파일은 받았는데 문법을 해석하지 못합니다. 문법 오류가 하나라도 있으면 그 파일 전체가 실행되지 않아 화면이 비어 있게 됩니다.', kill: ['chunk'] },
      { k: 'change', ask: 'v58에서 무엇이 바뀌었나?', cmd: 'git show v58 -- package.json | grep -A3 browserslist',
        out: `-  "browserslist": ["defaults", "iOS >= 13"]
+  "browserslist": ["last 2 Chrome versions", "last 2 Safari versions", "last 2 iOS versions"]
   (커밋 메시지: 번들 크기 줄이기)`,
        say: '지원 브라우저 목록을 좁히자 빌드 도구가 구형 브라우저용 변환을 멈췄습니다. 번들은 작아졌지만 구형 Safari는 읽지 못합니다.', hit: 'old' },
      { k: 'confirm', ask: '테스트는 왜 잡지 못했나?', cmd: 'cat playwright.config.ts | grep -A3 projects',
        out: `projects: [
  { name: 'chromium', use: devices['Desktop Chrome'] },
]`,
        say: 'E2E 테스트가 최신 Chromium 하나에서만 돕니다. 실제 사용자의 4%가 쓰는 환경은 한 번도 실행해 보지 않았습니다.' },
    ],
    cause: '지원 브라우저 목록을 좁혀 구형 Safari가 해석하지 못하는 문법이 번들에 들어갔고, 테스트는 최신 Chromium에서만 돌았습니다.',
    fix: { label: '롤백 후 지원 목록을 실제 사용자 기준으로', cmd: '1. v57로 롤백\n2. browserslist: 실제 사용자 통계에서 0.5% 이상인 브라우저 포함\n3. E2E에 WebKit 프로젝트 추가 (최신 엔진만 검증됨)\n   + CI에서 빌드 결과물 문법 검사(es-check), 구형 iOS 실기기 확인\n4. 배포 게이트: 브라우저별 오류 없는 세션 비율', say: '지원 범위는 느낌이 아니라 실제 사용자 통계로 정합니다. 배포 직후 브라우저별 오류율을 이전 릴리스와 비교하면 몇 분 안에 알 수 있습니다.' },
    lesson: '테스트는 통과했는데 일부만 깨지면 오류를 브라우저와 릴리스로 쪼갭니다.',
  },
  {
    id: 'tz', chn: 32, ch: '32장', map: 'front', title: '해외 사용자의 날짜가 하루 어긋난다',
    alert: '미국 사용자 신고입니다. "12월 18일로 예약했는데 화면에는 17일로 나와요." 한국에서는 정상입니다.',
    translate: '한 곳에서는 맞고 다른 곳에서는 틀리다면 환경에 따라 달라지는 값이 끼어 있습니다. 날짜에서 환경이 바꾸는 것은 시간대와 로케일입니다.',
    bad: {}, nodes: { br: 'bad' },
    routes: [['user', 'br', 'api', 'db']],
    cands: [['db', 'DB에 틀린 날짜가 저장됨'], ['api', 'API가 날짜를 잘못 변환'], ['parse', '브라우저가 날짜를 다른 시간대로 해석'], ['loc', '로케일별 표기 차이'], ['dst', '서머타임']],
    checks: [
      { k: 'scope', ask: '누구에게 일어나는가?', cmd: '신고자의 시간대 분류',
        out: `UTC-5 ~ UTC-8  (미주)       전부 하루 이름
UTC+0 ~ UTC+9  (유럽, 아시아) 정상`,
        say: 'UTC보다 느린 시간대 전부에서 일어납니다. 서머타임이라면 1시간 차이와 특정 기간에만 나타납니다. 표기 순서 문제라면 날짜 숫자 자체는 같아야 합니다.', kill: ['dst', 'loc'] },
      { k: 'where', ask: '서버가 준 값은 무엇인가?', cmd: 'curl -s https://api.example.com/v1/bookings/5512 | jq .date\nSELECT date FROM bookings WHERE id = 5512;',
        out: `"2026-12-18"

 2026-12-18`,
        say: 'DB와 API 모두 18일입니다. 값은 브라우저에서 바뀝니다.', kill: ['db', 'api'] },
      { k: 'confirm', ask: '브라우저는 그 값을 어떻게 해석하는가?', cmd: '개발자 도구 Console (Sensors에서 시간대를 뉴욕으로 설정)',
        out: `> new Date("2026-12-18").toString()
"Thu Dec 17 2026 19:00:00 GMT-0500"

> new Date("2026-12-18").toLocaleDateString("en-US")
"12/17/2026"`,
        say: '시각 없이 날짜만 있는 문자열은 UTC 자정으로 해석됩니다. 뉴욕에서 UTC 자정은 전날 저녁 7시입니다. 한국은 UTC보다 빨라 같은 날 오전 9시가 되므로 드러나지 않았습니다.', hit: 'parse' },
    ],
    cause: '날짜만 있는 값을 Date 객체로 만들어 사용자의 시간대로 표시해, UTC보다 느린 시간대에서 하루 앞당겨집니다.',
    fix: { label: '날짜는 날짜로, 시각은 UTC로 다룬다', cmd: '// 날짜만 있는 값: 시간대 변환을 하지 않는다\nnew Intl.DateTimeFormat(locale, { dateStyle: \'long\', timeZone: \'UTC\' }).format(new Date(\'2026-12-18\'));\n// 시각이 있는 값: "2026-12-18T05:00:00Z" 로 받아 사용자 시간대로 표시\n// 테스트: TZ=America/Los_Angeles 로도 실행', say: '"예약일"처럼 달력의 날짜인 값과 "결제 시각"처럼 한 순간인 값을 구분합니다. 테스트를 여러 시간대로 돌리면 배포 전에 잡힙니다.' },
    lesson: '지역에 따라 날짜가 다르면 시간대입니다. 개발자 도구에서 시간대를 바꿔 재현합니다.',
  }
);
