// 장애 시뮬레이터 시나리오. 수치와 명령 출력은 학습용으로 만든 예시다.
// k: change(무엇이 바뀌었나) scope(전부인가 일부인가) where(어느 구간인가) what(어느 자원인가) confirm(가설 확인)
window.SCENARIOS = [
  {
    id: 'cpu', ch: '2장 · 20장', title: 'API가 갑자기 느려졌다',
    alert: 'p99 응답 시간이 120ms에서 2,400ms로 뛰었습니다. 오류는 거의 없고, 그냥 느립니다.',
    translate: '느리다는 것은 무언가를 기다린다는 뜻입니다. 프로그램이 기다릴 수 있는 대상은 CPU 차례, 메모리, 디스크, 네트워크 건너편(DB, 외부 API), 락뿐입니다. 이 다섯을 하나씩 지웁니다.',
    bad: { lat: 2400, err: 2, cpu: 98 }, nodes: { app: 'bad' },
    routes: [['user', 'lb', 'app', 'db'], ['user', 'lb', 'app', 'cache']], slow: { edge: 'lb-app', f: 0.12 },
    cands: [['cpu', '앱 서버 CPU'], ['mem', '메모리 부족'], ['disk', '디스크 대기'], ['db', 'DB가 느림'], ['ext', '외부 API가 느림']],
    checks: [
      { k: 'change', ask: '언제부터인가? 그 시각에 무엇이 바뀌었나?', cmd: 'kubectl rollout history deploy/orders-api | tail -3',
        out: `REVISION  DEPLOYED   CHANGE-CAUSE
40        어제 11:20  주문 목록 페이지 크기 조정
41        오늘 14:02  쿠폰 코드 형식 검증 추가`,
        say: '그래프가 꺾인 시각이 14:02이고, 배포도 14:02입니다. (실제 kubectl rollout history에는 시각 열이 없습니다. 배포 시각은 배포 도구의 기록이나 kubectl get rs의 AGE로 확인합니다.) 장애 대부분은 변경에서 옵니다. 다만 아직은 정황일 뿐입니다.' },
      { k: 'scope', ask: '전부 느린가, 일부만 느린가?', cmd: '대시보드: 경로별 p99',
        out: `/v1/orders      2,410 ms
/v1/products    2,180 ms
/v1/users/me    2,050 ms
/health           940 ms`,
        say: '외부 API를 부르지 않는 경로와 헬스 체크까지 전부 느립니다. 특정 기능이 아니라 서버 자체의 자원 문제입니다.', kill: ['ext'] },
      { k: 'what', ask: 'CPU가 바쁜가?', cmd: 'top -b -n1 | head -8',
        out: `load average: 15.82, 14.90, 9.31        (코어 4개)
%Cpu(s): 97.3 us,  1.9 sy,  0.2 wa,  0.6 id
  PID USER   %CPU %MEM COMMAND
 2381 app   396.0 41.2 java`,
        say: 'load average가 코어 수의 네 배이고, us(계산)가 97%입니다. wa(디스크 대기)는 0.2%라 디스크는 아닙니다.', kill: ['disk'] },
      { k: 'what', ask: '메모리가 모자란가?', cmd: 'free -m',
        out: `       total   used   free  available
Mem:    7821   3310   1205       4102
Swap:      0      0      0`,
        say: 'available이 4GB 남아 있습니다. 메모리는 아닙니다.', kill: ['mem'] },
      { k: 'where', ask: 'DB에서 시간을 쓰는가?', cmd: '트레이스 한 건 열어 보기',
        out: `GET /v1/orders                2,402 ms
 ├─ CouponValidator.validate   2,371 ms
 ├─ db.query SELECT orders        18 ms
 └─ cache.get                      2 ms`,
        say: 'DB는 18ms입니다. 시간은 앱 코드 안의 한 함수가 씁니다.', kill: ['db'] },
      { k: 'confirm', ask: 'CPU를 쓰는 코드가 무엇인가?', cmd: 'jstack 2381 | grep -A2 RUNNABLE | grep "at " | sort | uniq -c | sort -rn | head -3',
        out: `182  java.util.regex.Pattern$Loop.match
182  com.shop.CouponValidator.validate(CouponValidator.java:41)
  6  sun.nio.ch.EPoll.wait`,
        say: '스레드 182개가 오늘 배포된 쿠폰 검증의 정규식 안에서 돌고 있습니다. 가설이 명령어로 확인됐습니다.', hit: 'cpu' },
    ],
    cause: '14:02 배포에 들어간 정규식이 특정 입력에서 끝없이 되돌아가며 CPU를 전부 씁니다.',
    fix: { label: '이전 버전으로 롤백', cmd: 'kubectl rollout undo deploy/orders-api', say: '원인을 고치는 것보다 되돌리는 것이 먼저입니다. 복구한 뒤에 정규식을 고치고, 입력 길이 제한과 부하 테스트를 더합니다.' },
    lesson: 'load average가 코어 수보다 크고 us가 높으면 CPU 포화입니다. 배포 직후라면 분석보다 롤백이 먼저입니다.',
  },
  {
    id: 'oom', ch: '2장', title: '프로세스가 이유 없이 죽는다',
    alert: 'orders-api가 몇 분마다 재시작합니다. 그때마다 502가 잠깐 나옵니다. 앱 로그에는 오류가 없습니다.',
    translate: '프로세스가 죽는 길은 셋뿐입니다. 스스로 종료하거나(로그가 남음), 예외로 죽거나(스택이 남음), 밖에서 시그널로 죽임을 당합니다(흔적 없음). "이유 없이"는 단서입니다. 앱이 기록할 틈도 없이 밖에서 죽였다는 뜻입니다.',
    bad: { mem: 97, err: 4, lat: 420 }, wave: 'saw', nodes: { app: 'bad' },
    routes: [['user', 'lb', 'app', 'db']], drop: { node: 'app', p: 0.9, windowed: true },
    cands: [['bug', '코드 예외로 크래시'], ['deploy', '배포나 사람이 재시작'], ['health', '헬스 체크 실패로 재시작'], ['oom', '메모리 부족으로 커널이 죽임'], ['hw', '서버 하드웨어 고장']],
    checks: [
      { k: 'what', ask: '죽기 직전 앱은 무엇을 남겼나?', cmd: 'journalctl -u orders-api -n 4',
        out: `14:31:07 INFO  GET /v1/orders 200 41ms
14:31:07 INFO  GET /v1/products 200 12ms
14:31:08 systemd: orders-api.service: Main process exited, code=killed, status=9/KILL
14:31:08 systemd: orders-api.service: Scheduled restart job`,
        say: '예외 스택이 없고 status=9/KILL입니다. 9번 시그널(SIGKILL)은 프로세스가 잡을 수 없어서 로그를 남기지 못합니다. 코드 예외는 아닙니다.', kill: ['bug'] },
      { k: 'change', ask: '누가 재시작했나? 무엇이 바뀌었나?', cmd: 'kubectl rollout history deploy/orders-api | tail -1',
        out: `REVISION  DEPLOYED   CHANGE-CAUSE
38        3일 전     이미지 리사이즈 기능 추가`,
        say: '사흘간 배포가 없었고 재시작 명령 기록도 없습니다. 사람이 한 일은 아닙니다. 다만 사흘 전 변경은 기억해 둡니다.', kill: ['deploy'] },
      { k: 'what', ask: '메모리는 어떤 모양으로 움직이나?', cmd: '대시보드: 앱 메모리 (왼쪽 지표의 톱니 모양)',
        out: `14:05  58%   (재시작 직후)
14:15  74%
14:25  91%
14:31  99%   → 프로세스 종료, 다시 58%`,
        say: '재시작하면 내려갔다가 쉬지 않고 오르는 톱니 모양입니다. 쓰고 돌려주지 않는 메모리가 있다는 뜻입니다. 메모리 누수의 전형입니다.' },
      { k: 'confirm', ask: '커널이 죽였는가?', cmd: 'dmesg -T | grep -i -E "out of memory|killed process"',
        out: `[14:31:08] Out of memory: Killed process 23817 (java)
           total-vm:9841220kB, anon-rss:7702144kB
[14:04:52] Out of memory: Killed process 22960 (java)
           total-vm:9790012kB, anon-rss:7698800kB`,
        say: '커널의 OOM Killer가 죽였습니다. 메모리가 바닥나면 커널은 가장 많이 쓰는 프로세스를 골라 SIGKILL을 보냅니다.', hit: 'oom', kill: ['health', 'hw'] },
      { k: 'confirm', ask: '컨테이너 환경이라면 어떻게 보이나?', cmd: 'kubectl describe pod orders-api-7d9f | grep -A3 "Last State"',
        out: `Last State:  Terminated
  Reason:    OOMKilled
  Exit Code: 137`,
        say: '종료 코드 137은 128 + 9(SIGKILL)입니다. 137을 보면 OOM부터 떠올립니다.' },
    ],
    cause: '사흘 전 추가된 이미지 리사이즈가 메모리를 돌려주지 않아 사용량이 계속 오르고, 한계에 닿을 때마다 커널이 프로세스를 죽입니다.',
    fix: { label: '힙 상한을 낮추고 누수 지점 추적', cmd: 'JAVA_OPTS="-Xmx5g -XX:+HeapDumpOnOutOfMemoryError"', say: '런타임의 상한을 컨테이너 한도보다 낮게 잡으면 커널이 아니라 런타임이 먼저 오류와 힙 덤프를 남깁니다. 덤프에서 가장 큰 객체를 찾아 누수를 고칩니다.' },
    lesson: '로그 없이 죽으면 밖에서 죽인 것이고, 그 대표가 OOM Killer입니다. dmesg와 종료 코드 137을 확인합니다.',
  },
  {
    id: 'disk', ch: '1장 · 2장', title: '쓰기만 실패한다',
    alert: '이미지 업로드 API가 전부 500을 냅니다. 조회 API는 정상입니다.',
    translate: '읽기는 되고 쓰기만 실패한다면, 쓸 곳이 없거나 쓸 권한이 없는 것입니다. 실패하는 요청과 성공하는 요청의 차이가 곧 단서입니다.',
    bad: { disk: 100, err: 28, lat: 150 }, nodes: { app: 'bad' },
    routes: [['user', 'lb', 'app', 'db']], drop: { node: 'app', p: 0.3 },
    cands: [['code', '업로드 코드 버그'], ['perm', '파일 권한 문제'], ['disk', '디스크 공간 없음'], ['inode', 'inode 고갈'], ['s3', '객체 스토리지 장애']],
    checks: [
      { k: 'scope', ask: '전부 실패하는가, 일부만 실패하는가?', cmd: '대시보드: 경로별 오류율',
        out: `POST /v1/uploads     100.0 %
GET  /v1/products      0.1 %
GET  /v1/orders        0.1 %`,
        say: '쓰기 경로만 전부 실패합니다. 서버 전체가 아니라 "쓰는 일"에 문제가 있습니다.' },
      { k: 'what', ask: '앱은 뭐라고 말하나?', cmd: 'grep ERROR /var/log/app/app.log | tail -2',
        out: `ERROR UploadService: java.io.IOException: No space left on device
ERROR UploadService: java.io.IOException: No space left on device`,
        say: '오류 문구가 원인을 그대로 말합니다. 코드 버그나 권한, 스토리지 장애가 아닙니다. 다만 이 문구는 공간이 없을 때와 inode가 없을 때 똑같이 나오므로 둘 중 무엇인지는 df로 가립니다.', kill: ['code', 'perm', 's3'] },
      { k: 'confirm', ask: '정말 공간이 없는가?', cmd: 'df -h /',
        out: `Filesystem      Size  Used Avail Use% Mounted on
/dev/nvme0n1p1  100G  100G     0 100% /`,
        say: '루트 디스크가 100%입니다.', hit: 'disk' },
      { k: 'confirm', ask: '공간이 아니라 inode가 모자란 것은 아닌가?', cmd: 'df -i /',
        out: `Filesystem       Inodes  IUsed   IFree IUse% Mounted on
/dev/nvme0n1p1  6553600 786432 5767168   12% /`,
        say: 'inode는 12%만 썼습니다. 작은 파일이 넘치는 경우는 아닙니다.', kill: ['inode'] },
      { k: 'where', ask: '무엇이 디스크를 채웠나?', cmd: 'du -xh /var/* --max-depth=1 | sort -rh | head -3',
        out: `81G   /var/log
79G   /var/log/app
1.2G  /var/lib`,
        say: '로그 폴더가 79GB입니다. 안을 보면 지난주에 켜 둔 debug.log 하나가 78GB입니다.' },
    ],
    cause: '디버그 로그를 켠 채로 두어 로그 파일이 디스크를 가득 채웠고, 업로드 임시 파일을 쓸 공간이 없어졌습니다.',
    fix: { label: '로그를 비우고 로그 회전 설정', cmd: 'truncate -s 0 /var/log/app/debug.log', say: '실행 중인 프로세스가 잡고 있는 파일은 rm으로 지워도 공간이 돌아오지 않습니다. truncate로 비웁니다. 그다음 logrotate를 설정하고 디스크 80% 알림을 겁니다.' },
    lesson: '쓰기만 실패하면 df -h부터 봅니다. 공간이 남는데도 실패하면 df -i로 inode를 봅니다.',
  },
  {
    id: 'slowq', ch: '10장', title: '한 API만 느리다',
    alert: '주문 내역 조회만 p99가 3초입니다. 다른 API는 아직 괜찮지만 조금씩 같이 느려지고 있습니다.',
    translate: '한 경로만 느리다면 그 경로만 하는 일이 원인입니다. 요청이 지나가는 구간을 나눠 어디서 시간을 쓰는지 봅니다.',
    bad: { lat: 2900, dbcpu: 96, pool: 86, err: 2 }, nodes: { db: 'bad', app: 'warn' },
    routes: [['user', 'lb', 'app', 'db']], slow: { edge: 'app-db', f: 0.1 },
    cands: [['appcpu', '앱 서버 CPU'], ['db', 'DB 쿼리'], ['net', '앱과 DB 사이 네트워크'], ['cache', '캐시 장애'], ['ext', '외부 API']],
    checks: [
      { k: 'scope', ask: '전부 느린가, 일부만 느린가?', cmd: '대시보드: 경로별 p99',
        out: `/v1/orders/history   3,120 ms
/v1/orders             410 ms   (평소 150)
/v1/products           380 ms   (평소 120)`,
        say: '한 경로가 유난히 느리고, 나머지는 그 여파로 조금 느려졌습니다. 이 경로만 하는 일을 봅니다.' },
      { k: 'where', ask: '어느 구간에서 시간을 쓰는가?', cmd: '트레이스 한 건 열어 보기',
        out: `GET /v1/orders/history         3,084 ms
 ├─ auth.verify                     3 ms
 ├─ db.query SELECT orders      3,051 ms
 └─ render                          9 ms`,
        say: '3,084ms 중 3,051ms가 쿼리 하나입니다. 앱 CPU, 캐시, 외부 API는 아닙니다.', kill: ['appcpu', 'cache', 'ext'] },
      { k: 'what', ask: 'DB는 어떤 상태인가?', cmd: 'DB 대시보드',
        out: `CPU            96 %
활성 연결      172 / 200
디스크 읽기    평소의 40배
네트워크 지연  0.3 ms`,
        say: 'DB가 일하느라 바쁩니다. 네트워크 지연은 0.3ms로 정상입니다.', kill: ['net'] },
      { k: 'confirm', ask: '그 쿼리는 어떻게 실행되는가?', cmd: 'EXPLAIN ANALYZE SELECT * FROM orders WHERE user_id = 8812 ORDER BY created_at DESC LIMIT 20;',
        out: `Limit  (actual time=3041.2..3041.3 rows=20)
  -> Sort  (Sort Key: created_at DESC)
     -> Seq Scan on orders  (rows=63)
          Filter: (user_id = 8812)
          Rows Removed by Filter: 48,201,050
Execution Time: 3041.6 ms`,
        say: 'Seq Scan입니다. 63건을 찾으려고 4,820만 행을 전부 읽고 버립니다. 인덱스가 없습니다.', hit: 'db' },
      { k: 'change', ask: '코드는 그대로인데 왜 지금인가?', cmd: '대시보드: orders 테이블 행 수 추이 (pg_class.reltuples 수집값, 최근 6개월)',
        out: `6개월 전     5,100,000 행
오늘        48,201,113 행`,
        say: '바뀐 것은 코드가 아니라 데이터의 양입니다. "무엇이 바뀌었나"에는 데이터와 트래픽도 포함됩니다.' },
    ],
    cause: 'orders 테이블에 user_id 인덱스가 없어, 데이터가 늘면서 조회마다 테이블 전체를 읽게 됐습니다.',
    fix: { label: '인덱스 추가', cmd: 'CREATE INDEX CONCURRENTLY idx_orders_user_created ON orders (user_id, created_at DESC);', say: 'CONCURRENTLY를 붙여 서비스 중단 없이 만듭니다. WHERE와 ORDER BY를 한 인덱스로 처리하도록 두 컬럼을 묶었습니다.' },
    lesson: '한 경로만 느리면 트레이스로 구간을 나누고, 쿼리라면 EXPLAIN으로 Seq Scan을 찾습니다.',
  },
  {
    id: 'pool', ch: '5장 · 14장', title: '남의 장애에 우리가 멈췄다',
    alert: '결제와 상관없는 상품 조회까지 전부 타임아웃입니다. 그런데 앱 서버 CPU는 5%로 한가합니다.',
    translate: 'CPU가 한가한데 느리다면 일하는 중이 아니라 기다리는 중입니다. 질문은 "누구를 기다리는가"로 바뀝니다.',
    bad: { lat: 3000, err: 42, cpu: 5, pool: 100 }, nodes: { ext: 'bad', app: 'bad' },
    routes: [['user', 'lb', 'app', 'ext'], ['user', 'lb', 'app', 'ext'], ['user', 'lb', 'app', 'db']], slow: { edge: 'app-ext', f: 0.03 }, drop: { node: 'app', p: 0.45 },
    cands: [['cpu', '앱 서버 CPU'], ['db', 'DB가 느림'], ['ext', '외부 결제 API 대기'], ['deploy', '방금 배포한 코드'], ['net', '사내 네트워크 장애']],
    checks: [
      { k: 'what', ask: '서버는 바쁜가?', cmd: 'top -b -n1 | head -3',
        out: `load average: 0.31, 0.42, 0.40        (코어 4개)
%Cpu(s):  4.1 us,  1.0 sy,  0.0 wa, 94.9 id`,
        say: '94.9%가 놀고 있습니다. 계산이 느린 것이 아닙니다. 모두가 무언가를 기다립니다.', kill: ['cpu'] },
      { k: 'change', ask: '무엇이 바뀌었나?', cmd: 'kubectl rollout history deploy/shop-api | tail -1',
        out: `REVISION  DEPLOYED   CHANGE-CAUSE
77        5일 전     장바구니 문구 수정`,
        say: '우리 쪽에서 바뀐 것은 없습니다. 바깥에서 바뀐 것을 의심합니다.', kill: ['deploy'] },
      { k: 'where', ask: '스레드들은 지금 무엇을 하고 있나?', cmd: 'jstack 4410 | grep -c "PaymentClient.charge"',
        out: `200

"http-worker-17" RUNNABLE   <- 소켓 응답 대기는 jstack에서 RUNNABLE로 보임
   at java.net.SocketInputStream.socketRead
   at com.shop.PaymentClient.charge(PaymentClient.java:58)
(같은 모양의 스레드 200개 / 전체 200개)`,
        say: '요청을 처리하는 스레드 200개 전부가 결제사의 응답을 기다리며 서 있습니다. 상품 조회 요청은 스레드를 얻지 못해 줄만 섭니다.', hit: 'ext' },
      { k: 'confirm', ask: '결제사는 정말 느린가?', cmd: 'curl -s -o /dev/null -w "%{time_total}s\\n" https://api.pay.example/health',
        out: `28.412s`,
        say: '평소 0.2초이던 응답이 28초입니다. 결제사 쪽 장애입니다.', kill: ['db', 'net'] },
      { k: 'confirm', ask: '왜 28초를 다 기다렸나?', cmd: 'grep -n -i timeout config/payment-client.yml',
        out: `(결과 없음)`,
        say: '타임아웃 설정이 없습니다. 기본값은 "영원히 기다린다"입니다. 남의 장애가 우리 스레드를 전부 붙잡은 이유입니다.' },
    ],
    cause: '외부 결제사가 느려졌는데 호출에 타임아웃이 없어, 스레드 전부가 결제 응답을 기다리며 묶였습니다.',
    fix: { label: '타임아웃 2초와 서킷 브레이커 적용', cmd: 'payment.timeout: 2s\npayment.circuit-breaker: { failure-rate: 50%, open: 30s }\npayment.max-concurrent: 40', say: '기다림에 상한을 두고, 실패가 계속되면 호출을 아예 끊고, 결제가 쓸 수 있는 스레드 수를 제한합니다. 결제는 실패해도 상품 조회는 살아 있게 됩니다.' },
    lesson: 'CPU가 한가한데 느리면 스레드 덤프로 무엇을 기다리는지 봅니다. 모든 외부 호출에는 타임아웃을 둡니다.',
  },
  {
    id: 'stampede', ch: '11장', title: '정각마다 DB가 치솟는다',
    alert: '매시 정각 직후 1~2분간 DB CPU가 100%가 되고 응답이 느려집니다. 그 뒤에는 저절로 회복됩니다.',
    translate: '정확히 반복되는 주기는 사람이 아니라 타이머가 만든 것입니다. 정각에 맞춰 돌아가는 것을 전부 꼽아 봅니다: 배치 작업, 만료 시간, 예약 발송.',
    bad: { hit: 18, dbcpu: 99, lat: 1900, err: 4, pool: 95 }, nodes: { cache: 'warn', db: 'bad' },
    routes: [['user', 'lb', 'app', 'db']], slow: { edge: 'app-db', f: 0.15 },
    cands: [['traffic', '정각의 트래픽 급증'], ['batch', '정각에 도는 배치 작업'], ['cache', '캐시가 한꺼번에 만료'], ['slowq', '새로 생긴 느린 쿼리'], ['deploy', '배포']],
    checks: [
      { k: 'scope', ask: '언제 일어나는가?', cmd: '대시보드: DB CPU (최근 6시간)',
        out: `10:00~10:02  100 %     11:00~11:02  100 %
12:00~12:02  100 %     13:00~13:02  100 %
그 밖의 시간   30 % 안팎`,
        say: '한 시간 간격으로 정확히 반복됩니다. 배포나 새 쿼리라면 계속 느려야 합니다.', kill: ['deploy', 'slowq'] },
      { k: 'what', ask: '정각에 요청이 몰리는가?', cmd: '대시보드: 초당 요청 수',
        out: `12:58  1,204 RPS
13:00  1,231 RPS
13:02  1,198 RPS`,
        say: '요청 수는 그대로입니다. 들어오는 양이 아니라 DB까지 도달하는 양이 늘었습니다.', kill: ['traffic'] },
      { k: 'change', ask: '정각에 도는 작업이 있는가?', cmd: 'crontab -l | grep -v "^#"',
        out: `0 3 * * *   /opt/jobs/settlement.sh
30 4 * * *  /opt/jobs/backup.sh`,
        say: '배치는 새벽에만 돕니다. 매시 정각과 무관합니다.', kill: ['batch'] },
      { k: 'confirm', ask: '캐시는 정각에 어떻게 되는가?', cmd: 'redis-cli info stats | grep keyspace  /  redis-cli ttl home:ranking',
        out: `평소     hits 95 %  misses  5 %
13:00    hits 18 %  misses 82 %

(integer) 3600     ← 모든 인기 키가 정각에 만들어져 정각에 만료`,
        say: '캐시 적중률이 정각에 95%에서 18%로 떨어집니다. 인기 키들의 만료 시각이 전부 같습니다.', hit: 'cache' },
      { k: 'confirm', ask: '그 순간 DB에는 무엇이 들어오는가?', cmd: 'SELECT count(*), left(query, 40) FROM pg_stat_activity WHERE state = \'active\' GROUP BY 2 ORDER BY 1 DESC LIMIT 2;',
        out: ` count | left
-------+------------------------------------------
   412 | SELECT ... FROM sales GROUP BY product_id
     3 | SELECT * FROM orders WHERE id = $1`,
        say: '같은 집계 쿼리 412개가 동시에 돌고 있습니다. 캐시가 비자 모든 요청이 같은 계산을 각자 다시 시킨 것입니다.' },
    ],
    cause: '인기 캐시 키의 만료 시각이 모두 정각으로 같아, 만료 순간 요청 전부가 DB로 몰려 같은 쿼리를 수백 번 실행합니다.',
    fix: { label: '만료 시간을 흩고 재계산은 한 번만', cmd: 'ttl = 3600 + random(0, 300)\nif (!cache.get(key) && lock.acquire(key)) { cache.set(key, compute(), ttl) }', say: '만료 시간에 무작위 값을 더해 한꺼번에 사라지지 않게 하고, 캐시가 비었을 때는 락을 잡은 한 요청만 다시 계산합니다.' },
    lesson: '주기가 정확하면 타이머를 찾습니다. 요청 수는 그대로인데 DB만 바쁘면 캐시 적중률을 봅니다.',
  },
  {
    id: 'dns', ch: '6장', title: '일부 사용자만 접속이 안 된다',
    alert: '"사이트가 안 열려요"라는 문의가 이어집니다. 사내에서는 잘 열리고, 서버 지표는 전부 정상입니다.',
    translate: '서버 지표가 정상인데 안 된다는 것은 요청이 서버에 도착하지 못했다는 뜻입니다. 서버가 아니라 서버 앞 구간을 봅니다: DNS, CDN, 인증서, 통신망.',
    bad: {}, nodes: { dns: 'bad' },
    routes: [['user', 'dns'], ['user', 'lb', 'app', 'db']], drop: { node: 'dns', p: 0.7, fade: true },
    cands: [['server', '서버 장애'], ['dns', 'DNS가 옛 주소를 알려 줌'], ['cdn', 'CDN 장애'], ['cert', '인증서 문제'], ['client', '사용자 기기 문제']],
    checks: [
      { k: 'scope', ask: '누가 안 되는가? 공통점이 있는가?', cmd: '고객 문의 분류',
        out: `A 통신사 사용자      41 건
B 통신사 사용자       2 건
사내, C 통신사        0 건
첫 문의: 어제 15:40`,
        say: '한 통신사 사용자에게 몰려 있습니다. 기기가 제각각이므로 기기 문제는 아닙니다. 시작 시각을 기억해 둡니다.', kill: ['client'] },
      { k: 'what', ask: '서버는 정말 정상인가?', cmd: '대시보드: 오류율과 요청 수',
        out: `오류율      0.1 %   (평소와 같음)
응답 시간   120 ms  (평소와 같음)
요청 수     어제 15시부터 30 % 감소`,
        say: '오류율이 아니라 요청 수가 줄었습니다. 서버는 받은 요청을 잘 처리하고 있고, 일부 요청이 아예 오지 않습니다.', kill: ['server'] },
      { k: 'change', ask: '어제 15시쯤 무엇이 바뀌었나?', cmd: '변경 기록 검색',
        out: `어제 15:02  DNS: www A 레코드 198.51.100.7 → 203.0.113.20
            (새 데이터센터로 이전)
어제 15:30  옛 서버 198.51.100.7 종료`,
        say: 'DNS 레코드를 바꾸고 28분 뒤에 옛 서버를 껐습니다. 유력한 용의자입니다.' },
      { k: 'confirm', ask: 'DNS 서버마다 같은 답을 주는가?', cmd: 'dig +short www.example.com @8.8.8.8  /  dig +short www.example.com @A통신사DNS',
        out: `203.0.113.20     ← 새 서버 (정상)

198.51.100.7     ← 옛 서버 (이미 꺼짐)`,
        say: 'A 통신사의 DNS는 아직 옛 주소를 알려 줍니다. 그 사용자들은 꺼진 서버로 가고 있습니다.', hit: 'dns', kill: ['cdn', 'cert'] },
      { k: 'confirm', ask: '왜 아직 옛 주소인가?', cmd: 'dig www.example.com @ns1.dns-provider.com | grep -A1 "ANSWER SECTION"',
        out: `;; ANSWER SECTION:
www.example.com.   86400   IN   A   203.0.113.20`,
        say: 'TTL이 86,400초, 곧 하루입니다. 각 통신사 DNS는 옛 답을 최대 하루 동안 기억합니다.' },
    ],
    cause: 'TTL이 하루인 DNS 레코드를 바꾸고 곧바로 옛 서버를 꺼서, 옛 주소를 캐시한 DNS를 쓰는 사용자가 꺼진 서버로 갑니다.',
    fix: { label: '옛 서버를 다시 켜서 새 서버로 넘겨 주기', cmd: '옛 서버 198.51.100.7 재기동 → 모든 요청을 203.0.113.20으로 프록시', say: '남의 DNS 캐시는 지울 수 없습니다. TTL이 지날 때까지 옛 주소도 응답하게 해야 합니다. 다음부터는 이전 며칠 전에 TTL을 60초로 낮춰 둡니다.' },
    lesson: '서버 지표가 정상인데 안 된다면 요청 수를 봅니다. 줄었다면 서버 앞 구간이고, dig로 DNS 서버별 답을 비교합니다.',
  },
  {
    id: 'cert', ch: '7장', title: '정각에 모든 접속이 끊겼다',
    alert: '09:00 정각부터 웹과 앱 모두 접속이 안 됩니다. 서버 CPU와 메모리는 정상이고, 들어오는 요청이 거의 없습니다.',
    translate: '정각에 딱 맞춰, 전부가, 서버는 멀쩡한 채로 끊겼습니다. 정해진 시각에 효력이 끝나는 것을 떠올립니다: 인증서, 도메인, 토큰, 계약.',
    bad: {}, nodes: { lb: 'bad' },
    routes: [['user', 'lb']], drop: { node: 'lb', p: 1, fade: true },
    cands: [['server', '서버 장애'], ['dns', 'DNS 문제'], ['cert', '인증서 만료'], ['fw', '방화벽 차단'], ['deploy', '배포']],
    checks: [
      { k: 'where', ask: '서버 안에서는 응답하는가?', cmd: 'curl -s localhost:8080/health',
        out: `{"status":"ok","db":"ok","cache":"ok"}`,
        say: '서버 안에서는 멀쩡합니다. 문제는 사용자와 서버 사이에 있습니다.', kill: ['server'] },
      { k: 'where', ask: '밖에서는 어디까지 가는가?', cmd: 'dig +short www.example.com  /  nc -zv www.example.com 443',
        out: `203.0.113.20

Connection to www.example.com 443 port [tcp/https] succeeded!`,
        say: '주소도 찾고 443 포트 연결도 됩니다. DNS와 방화벽은 아닙니다. 연결 뒤의 단계, TLS가 남습니다.', kill: ['dns', 'fw'] },
      { k: 'confirm', ask: '밖에서 HTTPS로 요청하면 뭐라고 하는가?', cmd: 'curl -sv https://www.example.com 2>&1 | tail -2',
        out: `* SSL certificate problem: certificate has expired
* Closing connection`,
        say: '인증서가 만료됐습니다. 브라우저와 앱은 만료된 인증서를 가진 서버와의 연결을 거부합니다.', hit: 'cert' },
      { k: 'confirm', ask: '언제 만료됐는가?', cmd: 'echo | openssl s_client -connect www.example.com:443 2>/dev/null | openssl x509 -noout -dates',
        out: `notBefore=Dec 18 00:00:00 2025 GMT
notAfter=Dec 18 00:00:00 2026 GMT`,
        say: '만료 시각이 UTC 00:00, 한국 시간으로 09:00입니다. 장애 시작 시각과 정확히 같습니다.', kill: ['deploy'] },
    ],
    cause: '1년짜리 인증서를 수동으로 갱신해 왔는데 올해는 아무도 갱신하지 않아 09:00에 만료됐습니다.',
    fix: { label: '인증서 갱신 후 로드밸런서에 적용', cmd: 'certbot --nginx -d www.example.com && systemctl reload nginx', say: '갱신으로 복구합니다. 재발을 막으려면 자동 갱신으로 바꾸고, 만료 30일 전과 7일 전에 알림이 오게 합니다. 사람의 기억에 맡기지 않습니다.' },
    lesson: '정각에 전부 끊기면 만료를 의심합니다. 서버 안에서는 되고 밖에서 안 되면 curl -v로 TLS 단계를 봅니다.',
  },
  {
    id: 'deploy', ch: '16장', title: '배포 직후 오류가 늘었다',
    alert: '14:02부터 주문 API의 5xx가 30%입니다. 같은 요청이 될 때도 있고 안 될 때도 있습니다.',
    translate: '될 때도 있고 안 될 때도 있다면 요청이 가는 곳이 여럿이고 그중 일부만 고장입니다. 30%라는 비율이 단서입니다. 무엇의 30%인지 찾습니다.',
    bad: { err: 30, lat: 160 }, nodes: { app: 'bad' },
    routes: [['user', 'lb', 'app', 'db']], drop: { node: 'app', p: 0.3 },
    cands: [['traffic', '트래픽 급증'], ['db', 'DB 장애'], ['deploy', '새 버전의 코드'], ['infra', '서버 고장'], ['ext', '외부 API 장애']],
    checks: [
      { k: 'change', ask: '14:02에 무엇이 바뀌었나?', cmd: 'kubectl rollout status deploy/orders-api',
        out: `Waiting for deployment "orders-api" rollout to finish:
3 out of 10 new replicas have been updated...
(v2.8.0, 14:01 시작)`,
        say: '14:01에 시작한 롤링 배포가 진행 중이고, 10개 중 3개가 새 버전입니다. 3/10은 30%입니다.' },
      { k: 'scope', ask: '어느 요청이 실패하는가?', cmd: '대시보드: 버전별 오류율',
        out: `v2.7.3  (7개 파드)     0.1 %
v2.8.0  (3개 파드)   100.0 %`,
        say: '새 버전으로 간 요청만 전부 실패합니다. 트래픽, 서버 고장, 외부 API라면 버전을 가리지 않습니다.', hit: 'deploy', kill: ['traffic', 'infra', 'ext'] },
      { k: 'what', ask: '새 버전은 왜 실패하는가?', cmd: 'kubectl logs -l version=v2.8.0 --tail=2',
        out: `ERROR: column "coupon_id" of relation "orders" does not exist
ERROR: column "coupon_id" of relation "orders" does not exist`,
        say: '새 코드가 아직 없는 컬럼을 씁니다. DB 자체는 정상입니다. 스키마 변경보다 코드가 먼저 나갔습니다.', kill: ['db'] },
    ],
    cause: 'coupon_id 컬럼을 추가하는 마이그레이션보다 그 컬럼을 쓰는 코드가 먼저 배포됐습니다.',
    fix: { label: '즉시 롤백', cmd: 'kubectl rollout undo deploy/orders-api', say: '원인을 알았더라도 먼저 되돌립니다. 그다음 순서를 지켜 다시 배포합니다. 컬럼 추가를 먼저 내보내고, 그 컬럼을 쓰는 코드는 그 뒤에 내보냅니다.' },
    lesson: '오류율이 딱 떨어지는 비율이면 무엇의 비율인지 찾습니다. 버전별, 서버별로 나눠 보면 드러납니다.',
  },
  {
    id: 'onebad', ch: '12장', title: '세 번에 한 번 실패한다',
    alert: '오류율이 33%입니다. 새로고침하면 되기도 하고 안 되기도 합니다. 최근 배포는 없었습니다.',
    translate: '비율이 단서입니다. 33%는 셋 중 하나입니다. 로드밸런서 뒤에 서버가 세 대라면 그중 한 대를 의심합니다.',
    bad: { err: 33, lat: 130 }, nodes: { app: 'warn', lb: 'warn' },
    routes: [['user', 'lb', 'app', 'db']], drop: { node: 'app', p: 0.33 },
    cands: [['code', '코드 버그'], ['db', 'DB 장애'], ['one', '서버 한 대만 고장'], ['lb', '로드밸런서 고장'], ['net', '네트워크 불안정']],
    checks: [
      { k: 'change', ask: '무엇이 바뀌었나?', cmd: '변경 기록 검색 (최근 48시간)',
        out: `배포          없음
설정 변경     없음
인프라        어제 22:10  app-3 장애로 수동 교체 (콘솔에서 직접 생성)`,
        say: '코드는 그대로입니다. 대신 서버 한 대를 손으로 새로 만들었습니다.', kill: ['code'] },
      { k: 'scope', ask: '어느 서버에서 실패하는가?', cmd: '대시보드: 서버별 오류율',
        out: `app-1     0.1 %
app-2     0.1 %
app-3    99.8 %`,
        say: 'app-3만 실패합니다. DB나 네트워크, 로드밸런서가 문제라면 세 대가 고르게 실패해야 합니다.', hit: 'one', kill: ['db', 'lb', 'net'] },
      { k: 'what', ask: 'app-3는 왜 실패하는가?', cmd: 'ssh app-3 "tail -1 /var/log/app/app.log; ulimit -n"   /   ssh app-1 "ulimit -n"',
        out: `ERROR accept: Too many open files
1024

65535`,
        say: 'app-3만 열 수 있는 파일 수가 1,024개입니다. 연결 하나가 파일 하나이므로 금방 바닥납니다. 손으로 만든 서버라 설정 하나가 빠졌습니다. 참고로 ulimit -n 은 지금 접속한 셸의 한도이므로, 실행 중인 앱의 실제 한도는 /proc/프로세스번호/limits 의 Max open files 줄에서 확인하는 것이 정확합니다.' },
      { k: 'confirm', ask: '로드밸런서는 왜 app-3로 계속 보내는가?', cmd: 'curl -s -o /dev/null -w "%{http_code}\\n" app-3:8080/health',
        out: `200`,
        say: '헬스 체크는 200입니다. "프로세스가 떠 있는가"만 확인하는 얕은 검사라서, 실제 요청은 실패하는데도 건강하다고 답합니다.' },
    ],
    cause: '손으로 만든 app-3에 파일 수 제한 설정이 빠져 연결을 받지 못하고, 얕은 헬스 체크는 이를 걸러 내지 못합니다.',
    fix: { label: 'app-3를 빼고 코드로 다시 생성', cmd: 'aws elbv2 deregister-targets --target-group-arn $TG --targets Id=$APP3_INSTANCE_ID\nterraform apply -replace=aws_instance.app[2]', say: '먼저 고장 난 서버를 로드밸런서에서 뺍니다. 그다음 다른 서버와 같은 코드로 다시 만듭니다. 헬스 체크는 프로세스가 떠 있는지만이 아니라 그 서버가 실제 요청을 처리할 수 있는지를 확인하도록 바꿉니다. 다만 DB 같은 공용 의존성까지 넣으면 DB가 잠깐 느려질 때 세 대가 한꺼번에 빠지므로 넣지 않습니다.' },
    lesson: '오류율이 1/N이면 N개 중 하나를 의심합니다. 서버를 손으로 만들면 설정이 어긋납니다.',
  },
  {
    id: 'queue', ch: '13장', title: '메일이 몇 시간째 오지 않는다',
    alert: 'API 응답은 정상입니다. 그런데 "주문 확인 메일이 안 와요"라는 문의가 쌓입니다.',
    translate: '요청은 성공했는데 결과가 오지 않는다면 뒤에서 따로 처리하는 일이 밀린 것입니다. 큐를 사이에 둔 세 구간을 봅니다: 넣는 쪽, 큐, 꺼내는 쪽.',
    bad: { queue: 48000 }, nodes: { queue: 'bad' },
    routes: [['user', 'lb', 'app', 'queue'], ['user', 'lb', 'app', 'db']], slow: { edge: 'app-queue', f: 0.5 },
    cands: [['api', 'API가 메일 작업을 넣지 않음'], ['broker', '큐 서비스 장애'], ['worker', '워커가 처리하지 못함'], ['smtp', '메일 발송 서비스 장애'], ['spam', '스팸함으로 분류됨']],
    checks: [
      { k: 'where', ask: '큐에 들어가기는 하는가?', cmd: 'aws sqs get-queue-attributes --queue-url $MAIL_Q --attribute-names ApproximateNumberOfMessages\n# 가장 오래된 메시지의 나이는 큐 속성이 아니라 CloudWatch 지표(AWS/SQS ApproximateAgeOfOldestMessage)로 봅니다',
        out: `ApproximateNumberOfMessages:          48,213
ApproximateAgeOfOldestMessage:        11,520   (3시간 12분)`,
        say: '메시지 4만 8천 건이 쌓여 있습니다. 넣는 쪽과 큐는 정상입니다. 꺼내는 쪽이 일하지 못합니다.', kill: ['api', 'broker'] },
      { k: 'what', ask: '워커는 살아 있는가?', cmd: 'kubectl get pods -l app=mail-worker',
        out: `NAME              READY  STATUS            RESTARTS
mail-worker-a1    0/1    CrashLoopBackOff  212
mail-worker-b7    0/1    CrashLoopBackOff  209
mail-worker-c3    0/1    CrashLoopBackOff  214`,
        say: '워커 전부가 죽고 살아나기를 200번 넘게 반복합니다. 메일 서비스까지 가지도 못했습니다.', hit: 'worker', kill: ['smtp', 'spam'] },
      { k: 'confirm', ask: '워커는 왜 죽는가?', cmd: 'kubectl logs mail-worker-a1 --previous | tail -3',
        out: `processing message id=af31-77c2 ...
KeyError: 'email'
    at render_order_mail (mail.py:42)`,
        say: '죽을 때마다 같은 메시지 id입니다. email 값이 없는 메시지 하나를 받고, 죽고, 그 메시지를 다시 받고, 또 죽습니다. 워커는 다시 뜰 때마다 되돌아온 이 메시지를 만나 곧 죽으므로, 나머지 4만 8천 건은 거의 처리되지 못합니다.' },
      { k: 'change', ask: '그 메시지는 어디서 왔는가?', cmd: '변경 기록 검색',
        out: `오늘 10:40  비회원 주문 기능 출시
            (비회원 주문에는 email 대신 phone만 있음)`,
        say: '새 기능이 워커가 예상하지 못한 모양의 메시지를 넣기 시작했습니다.' },
    ],
    cause: '처리할 수 없는 메시지 하나가 워커를 계속 죽여 큐 전체가 막혔습니다. 독 메시지를 따로 빼는 장치가 없었습니다.',
    fix: { label: '독 메시지를 DLQ로 보내고 워커 재개', cmd: 'RedrivePolicy: { deadLetterTargetArn: mail-dlq, maxReceiveCount: 5 }', say: '다섯 번 실패한 메시지는 별도의 큐(DLQ)로 옮겨 뒤 메시지가 흐르게 합니다. 워커는 메시지 하나의 오류로 죽지 않게 고치고, 가장 오래된 메시지의 나이에 알림을 겁니다.' },
    lesson: '성공했는데 결과가 없으면 큐 길이와 가장 오래된 메시지의 나이를 봅니다. 같은 메시지에서 반복해 죽으면 독 메시지입니다.',
  },
  {
    id: 'retry', ch: '14장', title: '짧은 장애가 끝나지 않는다',
    alert: 'DB가 30초 멈췄다가 복구됐습니다. 그런데 10분이 지나도 과부하가 풀리지 않고, 요청 수가 평소의 네 배입니다.',
    translate: '원인이 사라졌는데 증상이 남았다면, 증상이 스스로를 먹여 살리고 있는 것입니다. 실패가 부하를 만들고 그 부하가 다시 실패를 만드는 고리를 찾습니다.',
    bad: { lat: 3100, err: 55, cpu: 92, dbcpu: 100, pool: 100 }, nodes: { app: 'bad', db: 'bad' }, spawn: 3.5,
    routes: [['user', 'lb', 'app', 'db']], slow: { edge: 'app-db', f: 0.2 }, drop: { node: 'app', p: 0.55 },
    cands: [['ddos', '외부 공격'], ['real', '실제 사용자 급증'], ['db', 'DB가 아직 고장'], ['retry', '재시도가 만든 부하'], ['deploy', '배포']],
    checks: [
      { k: 'what', ask: '요청은 얼마나 늘었고, 사용자도 늘었는가?', cmd: '대시보드: 요청 수와 고유 사용자 수',
        out: `초당 요청 수      1,200 → 4,900
고유 사용자 수   18,400 → 18,300`,
        say: '사용자는 그대로인데 요청만 네 배입니다. 한 사람이 평소보다 네 배 요청한다는 뜻입니다.', kill: ['real'] },
      { k: 'scope', ask: '늘어난 요청은 누가 보내는가?', cmd: '액세스 로그에서 사용자별 중복 요청 세기',
        out: `user=8812  POST /v1/orders  body-hash=9f3a  ×4  (0.3초 안에)
user=5120  GET  /v1/cart                    ×4  (0.2초 안에)
User-Agent: ShopApp/5.2 (우리 앱)`,
        say: '같은 사용자가 같은 요청을 0.3초 안에 네 번 보냅니다. 보내는 것은 우리 앱입니다. 공격이 아닙니다.', kill: ['ddos'] },
      { k: 'what', ask: 'DB는 아직 고장인가?', cmd: 'DB 대시보드',
        out: `상태           정상 (복구 완료 14:20:31)
CPU            100 %
대기 중인 쿼리  3,800`,
        say: 'DB 자체는 고쳐졌습니다. 다만 밀려드는 쿼리를 감당하지 못합니다.', kill: ['db', 'deploy'] },
      { k: 'confirm', ask: '앱은 실패하면 어떻게 하는가?', cmd: 'grep -n -A3 "retry" src/api/client.ts',
        out: `41:  retry: {
42:    retries: 3,
43:    delay: 0,
44:  },`,
        say: '실패하면 기다리지 않고 즉시 세 번 더 보냅니다. 실패가 늘수록 요청이 네 배가 되고, 그 부하가 다시 실패를 만듭니다.', hit: 'retry' },
    ],
    cause: '앱이 실패한 요청을 대기 없이 세 번 재시도해, 30초 장애가 스스로 유지되는 네 배의 부하로 바뀌었습니다.',
    fix: { label: '요청을 덜어 내고 재시도에 간격 두기', cmd: '서버: 한도를 넘는 요청은 즉시 429로 거절 (부하 차단)\n앱:   delay = min(30s, 1s × 2^n) × random(0.5, 1.5)', say: '먼저 서버가 감당할 만큼만 받고 나머지는 바로 거절해 숨통을 틔웁니다. 앱의 재시도는 간격을 두 배씩 늘리고 무작위 값을 섞어 한꺼번에 몰리지 않게 합니다. 로그의 POST /v1/orders처럼 멱등하지 않은 요청은 그대로 재시도하면 주문이 중복되므로, 멱등성 키를 붙이거나 자동 재시도 대상에서 뺍니다.' },
    lesson: '원인이 사라졌는데 과부하가 남으면 재시도를 의심합니다. 사용자 수는 그대로인데 요청만 늘었는지 봅니다.',
  },
  {
    id: 'chunk', ch: '30장', title: '배포 후 화면이 하얗게 된다',
    alert: '배포 뒤 "결제 화면으로 넘어가면 하얀 화면만 나와요"라는 문의가 옵니다. 서버 API 지표는 전부 정상입니다.',
    translate: 'API가 정상인데 화면이 깨진다면 문제는 브라우저가 받는 파일에 있습니다. 배포 순간에는 옛 HTML을 가진 사용자와 새 HTML을 가진 사용자가 함께 존재합니다.',
    bad: { jserr: 22, hit: 70 }, nodes: { cdn: 'bad' },
    routes: [['user', 'br', 'cdn'], ['user', 'br', 'cdn'], ['user', 'br', 'api', 'db']], drop: { node: 'cdn', p: 0.5 },
    cands: [['api', 'API 서버 장애'], ['bug', '새 코드의 버그'], ['old', '옛 파일이 지워짐'], ['cdn', 'CDN 장애'], ['browser', '특정 브라우저 문제']],
    checks: [
      { k: 'what', ask: '브라우저에서는 어떤 오류가 나는가?', cmd: '오류 수집 도구: 배포 후 급증한 오류',
        out: `TypeError: Failed to fetch dynamically imported module:
  https://www.example.com/assets/checkout.a1b2c3.js
발생 3,412 건 / 영향받은 사용자 2,870 명`,
        say: '결제 화면의 코드 조각 파일을 받지 못했습니다. API 호출까지 가지도 못했습니다.', kill: ['api'] },
      { k: 'scope', ask: '누구에게 일어나는가?', cmd: '오류 수집 도구: 릴리스별, 브라우저별 분포',
        out: `릴리스 v41 (배포 전에 연 탭)    3,412 건
릴리스 v42 (배포 후에 연 탭)        0 건
Chrome 61 %  Safari 30 %  기타 9 %   (평소 비율과 같음)`,
        say: '배포 전에 페이지를 열어 둔 사용자에게만 일어납니다. 새 코드를 받은 사용자는 멀쩡하므로 새 코드의 버그가 아닙니다. 브라우저도 가리지 않습니다.', kill: ['bug', 'browser'] },
      { k: 'where', ask: '그 파일은 지금 있는가?', cmd: 'curl -sI https://www.example.com/assets/checkout.a1b2c3.js | head -1\ncurl -sI https://www.example.com/assets/checkout.9f8e7d.js | head -1',
        out: `HTTP/2 404

HTTP/2 200`,
        say: '옛 이름의 파일은 404이고 새 이름의 파일은 200입니다. CDN은 일하고 있습니다. 옛 파일이 없어졌을 뿐입니다. (없는 경로에 index.html을 돌려주는 SPA 폴백 구성이라면 404 대신 text/html의 200이 오므로 Content-Type도 함께 봅니다.)', kill: ['cdn'] },
      { k: 'confirm', ask: '옛 파일은 왜 없어졌나?', cmd: 'grep -n "s3 sync" scripts/deploy.sh',
        out: `12: aws s3 sync dist/ s3://my-site --delete`,
        say: '--delete가 새 빌드에 없는 파일을 전부 지웁니다. 옛 HTML을 가진 사용자는 지워진 파일 이름을 요청하게 됩니다.', hit: 'old' },
    ],
    cause: '배포 스크립트가 옛 버전의 자산 파일을 지워, 배포 전에 페이지를 연 사용자가 다음 화면의 코드를 받지 못합니다.',
    fix: { label: '옛 자산을 복원하고 삭제 옵션 제거', cmd: 'aws s3 sync s3://my-site-releases/v41/assets s3://my-site/assets\n# deploy.sh 에서 --delete 제거, 옛 자산은 30일 뒤 수명 주기 규칙으로 정리', say: '옛 파일을 되살리면 열려 있는 탭이 바로 회복됩니다. 앞으로는 옛 자산을 한동안 남겨 두고, 조각을 못 받으면 한 번만 새로고침하는 코드를 더합니다.' },
    lesson: '프론트엔드 오류는 릴리스별로 나눠 봅니다. 옛 릴리스에서만 나면 배포가 옛 파일을 지웠는지 확인합니다.',
  },
];
