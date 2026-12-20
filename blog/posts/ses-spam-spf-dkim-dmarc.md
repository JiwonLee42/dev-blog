링큐에 비밀번호 재설정 기능을 붙였다. 이메일을 입력하면 재설정 메일을 보내고, 메일의 링크에서 새 비밀번호를 두 번 입력하는 흐름이다. 메일은 AWS SES로 보낸다.

기능은 동작했는데, 메일이 Gmail **스팸함**으로 들어갔다. 받는 사람 입장에서는 메일이 안 온 것과 같다.

## 원인: 발신 도메인을 증명하지 못했다

Gmail은 "이 메일이 정말 그 도메인에서 보낸 게 맞는지"를 DNS 레코드로 확인한다. 세 가지가 있다.

### 1. SPF: 이 서버가 보내도 되는가

발신 도메인의 DNS에 "SES가 우리 도메인 이름으로 메일을 보내도 된다"고 적어 둔다.

```text
TXT @ "v=spf1 include:amazonses.com ~all"
```

다만 Gmail은 SPF 하나가 실패했다고 바로 스팸으로 보내지는 않고, DMARC 정책과 함께 본다.

### 2. DKIM: 중간에 바뀌지 않았는가 (가장 중요)

메일에 전자 서명을 붙이고, 수신 측이 DNS의 공개키로 서명을 검증한다. SES 콘솔의 Verified identities → 발신 도메인 → DKIM에서 CNAME 3개를 받아 DNS에 넣는다.

```text
CNAME  xxxxx._domainkey.yourdomain.com  →  xxxxx.dkim.amazonses.com
```

DKIM 없이 SES로 보내면 Gmail은 거의 스팸으로 분류한다.

### 3. DMARC: 검증에 실패하면 어떻게 할까

SPF와 DKIM을 설정한 뒤, 검증에 실패한 메일을 어떻게 처리할지 정책을 둔다. 처음에는 `p=none`으로 관찰만 하는 게 안전하다.

```text
TXT _dmarc "v=DMARC1; p=none; rua=mailto:리포트받을주소"
```

## From 주소도 확인해야 한다

발신 주소가 `gmail.com` 도메인이면 위 레코드를 직접 넣을 방법이 없다. Gmail 도메인의 DNS는 내가 관리하지 않기 때문이다. SES에서 인증한 **자체 도메인** 주소(예: `noreply@서비스도메인`)로 보내야 한다.

## 배운 것

- 메일 발송은 "보냈다"로 끝나지 않는다. 받는 쪽이 신뢰할 수 있게 도메인을 증명해야 도착한다.
- 우선순위는 DKIM → SPF → DMARC 순으로 챙긴다.
- 발신 주소는 내가 DNS를 관리하는 도메인이어야 한다.
