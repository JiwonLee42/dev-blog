전화왔어는 AI 캐릭터가 사용자에게 전화를 거는 앱이다. Android 쪽에서 맡은 일은 "전화가 온다 → 받는다 → 실시간으로 대화한다"를 진짜 전화처럼 만드는 것이었다.

## 전체 흐름

```text
FCM 착신
 → CallStyle 알림 / 수신 화면
 → 수락 API (callId + wsTicket)
 → WebSocket 연결
 → AudioRecord로 마이크 PCM 송신
 → AudioTrack으로 AI 음성 재생
 → 종료 및 자원 해제
```

## 1. 전화가 온다: FCM과 CallStyle

통화는 data-only FCM으로 받는다. `FirebaseMessagingService`에서 `type == CALL`이면 `callId`, 캐릭터 이름, 프로필 이미지를 꺼내 통화 알림을 만든다.

앱이 어떤 상태인지에 따라 보여 주는 방식이 다르다.

- **앱을 보고 있을 때**: `AppVisibilityTracker`로 `MainActivity`가 보이는지 확인하고, 앱 안의 수신 모달을 띄운다
- **앱 밖이거나 잠금 상태일 때**(`KeyguardManager`로 확인): `CallStyle` 알림을 띄우고 `fullScreenIntent`로 `IncomingCallActivity`를 연다

`CallStyle`은 Android가 제공하는 전화 전용 알림 스타일이다. 일반 알림과 달리 잠금화면에서도 전화처럼 크게 뜨고, 수락·거절 버튼이 붙는다.

```kotlin
val caller = Person.Builder()
    .setName(characterName)
    .setIcon(IconCompat.createWithBitmap(profileBitmap))
    .setImportant(true)
    .build()

NotificationCompat.CallStyle.forIncomingCall(
    caller,         // 발신자 이름과 프로필
    declineIntent,  // 거절 버튼
    answerIntent    // 수락 버튼
)
```

통화 전용 고중요도 알림 채널을 따로 만들고, 채팅방으로 이동하는 버튼은 `addAction`으로 붙였다. Android 버전별로 전체 화면 알림 권한도 확인해야 한다.

## 2. 받는다: 수락과 거절

- **수락** → `/calls/{callId}/accept`. 응답으로 `callId`와 일회용 `wsTicket`을 받는다. 통화 화면으로 넘어가고, 알림은 `forOngoingCall()`로 바꾼다
- **거절** → `/calls/{callId}/reject`. 알림과 수신 화면을 닫는다

수락 버튼을 두 번 누르거나, 이미 끝난 전화에 수락을 누르는 경우도 처리해야 한다.

### 티켓을 화면 사이로 넘기기

수락은 수신 화면에서 일어나는데, 소켓 연결은 통화 화면에서 한다. 그래서 수락 결과를 `PendingCallConnectionStore`에 잠깐 저장해 두고, 통화 화면이 열리면 `consume(callId)`로 꺼내 쓴다.

처음에는 저장(`save`)만 있고 꺼내는 쪽이 없어서, 수락까지는 되는데 소켓이 안 열렸다. 연결 고리를 이렇게 이었다.

1. `CallViewModel`이 `consume(callId)`로 `wsTicket`을 꺼낸다
2. `startSession()`을 `startSession(wsTicket)`으로 바꿔 티켓을 넘긴다
3. 그 안에서 `CallStreamingRepository.connect(wsTicket)`을 호출한다
4. 반환된 `Flow<CallStreamingEvent>`를 구독하고, `Ready`가 오면 화면을 연결됨 상태로 바꾼다. `Failed`, `Ended`는 종료 처리로 보낸다

## 3. 대화한다: PCM과 WAV

### PCM이 뭔가

PCM(Pulse Code Modulation)은 마이크로 들어온 소리 파형을 일정 간격으로 재서 숫자 배열로 만든 것이다. 압축하지 않은 오디오라 크기는 크지만 실시간 처리에 알맞다.

- **샘플레이트**: 1초에 몇 번 재는가 (16,000Hz면 1초에 16,000번)
- **인코딩**: 잰 값 하나를 어떤 숫자로 저장하는가 (16bit 정수)
- **채널**: 몇 채널인가. 이 프로젝트는 입력과 출력 모두 Mono(`CHANNEL_IN_MONO`, `CHANNEL_OUT_MONO`)

Mono, 16bit면 순간마다 값이 하나이고 2바이트다. 데이터는 이 프레임 크기의 배수로 넘겨야 한다.

### 마이크 → 서버

- `AudioRecord`로 16kHz, Mono, PCM 16bit로 캡처하고 20~40ms 단위로 읽는다
- 읽은 PCM을 WebSocket 바이너리 메시지로 바로 보낸다
- 서버가 `CALL_READY`를 보내기 전에 사용자가 말할 수 있으니, 그 전에는 목록에 모아 두었다가 준비되면 순서대로 보낸다
- 음소거일 때는 녹음을 멈추지 않고 값이 0인 PCM을 보낸다

### 서버 → 스피커

서버는 AI 음성을 문장마다 WAV로 보낸다. 재생 방법은 두 가지였다.

1. WAV를 그대로 `MediaPlayer` 계열로 차례로 재생한다. 파싱은 필요 없지만 바이트 배열을 넘길 데이터 소스가 따로 필요하다
2. WAV에서 PCM만 꺼내 `AudioTrack`으로 재생한다. 파서가 필요하지만 지연과 중단을 직접 제어할 수 있다

서버가 PCM 16bit, 24kHz, Mono를 보장해 줘서 2번을 골랐다.

**WAV 파싱.** WAV 안에는 RIFF 헤더, `fmt` 청크, (다른 청크가 있을 수 있고) `data` 청크가 있다. 흔히 "앞 44바이트를 자르면 PCM"이라고 하지만, 중간에 다른 청크가 끼면 틀린다. 그래서 청크를 **이름으로** 찾아 `data` 안의 PCM을 꺼냈다.

**재생 순서.** 받은 WAV를 바로 재생하면 문장이 겹친다. `Channel`에 순서대로 쌓고, 재생 코루틴 하나가 하나씩 꺼내 재생한다.

```kotlin
private val queue = Channel<ByteArray>(Channel.UNLIMITED)

fun enqueue(wav: ByteArray) { queue.trySend(wav) }

fun clear() {
    // 사용자가 끼어들면: 쌓인 음성을 비우고 재생 중인 것도 멈춘다
    while (queue.tryReceive().isSuccess) { }
    audioTrack.pause()
    audioTrack.flush()
}
```

사용자가 AI 말에 끼어들면 서버가 `AI_SPEECH_CANCELED`를 보낸다. 이때 `clear()`로 큐를 비운다.

### 바이너리를 못 받고 있었다

처음 만든 `WebSocketListener`에는 `onMessage(text: String)`만 있었다. 서버의 WAV는 바이너리 프레임이라 `onMessage(webSocket, bytes: ByteString)`을 오버라이드하지 않으면 **도착 자체를 못 받는다.** 바이너리 수신 경로를 추가하고, 이벤트에 `AudioReceived(wav)`와 `SpeechCanceled`를 넣어 `CallViewModel`이 각각 `enqueue`, `clear`를 부르게 했다.

## 4. 끊는다: 정리 순서

통화 상태는 `RINGING → CONNECTING → CONNECTED → ENDED/FAILED`로 관리한다. 종료할 때는 순서가 중요하다.

```text
오디오 중지 → WebSocket 종료 → /calls/{callId}/end → Telecom 연결 해제 → 알림 제거
```

오디오를 먼저 멈추지 않으면 닫힌 소켓에 계속 쓰려다 오류가 난다.

## 역할 나누기

| 구성 요소 | 책임 |
|---|---|
| `CallIncomingViewModel` | 착신 수락·거절 REST |
| `CallConnectionStore` | 수락 결과와 `wsTicket` 임시 전달 |
| `CallViewModel` | 통화 화면 전체 흐름 조정 |
| `CallSessionRepository` | 오디오 포커스와 출력 장치 |
| `CallStreamingRepository` | WebSocket과 PCM 송수신 |
| `CallAudioPlayer` | WAV 파싱, 재생 큐, `AudioTrack` |
| `CallNotificationManager` | 알림 생성·제거 |

## 배운 것

- PCM 코드를 짜기 전에 서버와 포맷(샘플레이트, 채널, 엔디안, 프레임 크기)부터 맞춘다.
- WAV는 44바이트 고정 헤더라고 가정하지 않는다. 청크를 이름으로 찾는다.
- 실시간 음성은 "받는 대로 재생"이 아니라 큐에 쌓고 하나씩 재생해야 끼어들기와 순서를 다룰 수 있다.
