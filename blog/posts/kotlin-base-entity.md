java에서 코틀린으로 spring boot 프로젝트를 전환하면서 가장 기초적인 BaseEntity 작성부터 접근 제어자나 getter, setter 측면에서 다른 점이 은근히 많아서 정리해보고자 했다. 


```kotlin
// 컴파일 에러
var createdAt: LocalDateTime
// "Property must be initialized"

// null로 초기화 (nullable 타입)
var createdAt: LocalDateTime? = null

// lateinit (non-null 타입이지만 나중에 초기화)
lateinit var createdAt: LocalDateTime
```

자바에서는 `LocalDateTime createdAt;`이라고 하면 자동으로 `null`로 초기화돼서 신경 쓸 일이 없다.
근데 Kotlin은 모든 프로퍼티를 명시적으로 초기화해야 컴파일이 된다. 
자바에서는 다음과 같이 정의한다. 이렇게 하면 null로 초기화가 되는데 코틀린에서는 자동으로 안된다. 

```java
@MappedSuperclass  
@QuerySupertype // QClass 생기지 않도록 설정  
@EntityListeners(AuditingEntityListener::class)  
class BaseEntity {  
    @CreatedDate  
    @JsonFormat(  
        shape = JsonFormat.Shape.STRING,  
        pattern = "yyyy-MM-dd HH:mm:ss",  
        timezone = "Asia/Seoul")  
    var createdAt: LocalDateTime? = null;  
  
    @LastModifiedDate  
    @JsonFormat(  
        shape = JsonFormat.Shape.STRING,  
        pattern = "yyyy-MM-dd HH:mm:ss",  
        timezone = "Asia/Seoul")  
    var modifiedAt: LocalDateTime? = null;
```

그렇다면 lateinit이라는 게 있는데 이걸 안 쓰는 이유가 궁금할 것이다.

나중에 초기화를 하는 게 lateinit인데, JPA Auditing에는 부적합하다.

1. lateinit은 non-null 타입에만 가능하다. primitive, nullable 타입에 사용할 수 없다. 
	- modifiedAt은 초기에 null이 될 수 있기 때문에 

2. 초기화 전 접근 시 예외 
	- JPA에서 초기화하기 전에 읽게 되면 UninitializedPropertyAccessException 예외가 터진다. 예를 들어 save() 호출 전에 로그를 찍으면 안된다. 
3. 데이터베이스에 null이 들어갈 수도 있는데 어쩌다가.. 이걸 아예 non null로 받으면 터짐

-> 그렇지만 null로 초기화하게 되면 , 웬만하면 createdAt이 있을 텐데도 nullable 체크를 매번 해줘야 하는 번거로움이 있다. 

#### 대안

1. 초기값을 now()로 설정
2. protected set으로 외부 변경 차단
	- var로 두게 되면 외부에서도 변경 가능한 public인 셈이다.
	- JPA Auditing이 reflection으로 값을 주입할 수 있으려면 setter가 있어야 하는데 , 외부에서는 변경이 불가능하게 protected set으로 설정한다. 
	- 이렇게 하면 같은 패키지와 하위 클래스만 접근이 가능하고, 다른 코드에서는 read only만 가능하다. 
	- 참고: protected는 코틀린에서 패키지 무관하게 하위 클래스만 접근 가능하다. 
	```kotlin
	var createdAt: LocalDateTime = LocalDateTime.now()
    protected set
	```
3. `@Prepersist` 사용
	- 이 방법은 JpaAuditing을 안쓰고 persist를 직접 해줘야 한다.  
	- entityManager.persist(entity) 를 호출하고 실제 SQL insert 실행 사이에 끼어들어서 메서드를 실행한다. 
	- Insert 직전에 다시 한번 now로 초기화한다. 
	- 이렇게 하면 두 번이나 초기화가 된다. 객체 생성 시, insert 직전 이렇게 두번! -> 두 시점 사이 시간차가 있을 수 있으므로
	- Auditing을 안써서 별도 설정이 필요 없지만 직접 제어해야 해서 불편하다. Update도 별도로 설정해줘야한다. 
	

### Getter와 Setter

protected set이란 그럼 무엇인가..

#### var의 동작 원리

kotlin에서 var로 선언한 변수는 컴파일러가 자동으로 getter, setter를 생성해준다. 
다음 두 버전이 동일한 내용이라고 보면 된다. 


코틀린 작성 코드

```kotlin
var createdAt: LocalDateTime? = LocalDateTime.now()
```

자바 작성 코드

Lombok의 @Getter, @Setter를 사용해줄 수도 있다. 

```java
private LocalDateTime createdAt = LocalDateTime.now();

public LocalDateTime getCreatedAt() {        // getter
    return createdAt;
}

public void setCreatedAt(LocalDateTime value) {  // setter
    this.createdAt = value;
}
```

#### 코틀린에서의 가시성 분리 문법

kotlin은 getter, setter의 가시성을 다르게 지정할 수가 있다. 
getter는 public, setter는 protected로 하고 싶다면 protected set으로 명시해주면 되는 것이다. 


### 최종 BaseEntity

```kotlin
@MappedSuperclass  
@QuerySupertype // QClass 생기지 않도록 설정  
@EntityListeners(AuditingEntityListener::class)  
class BaseEntity {  
    @CreatedDate  
    @JsonFormat(  
        shape = JsonFormat.Shape.STRING,  
        pattern = "yyyy-MM-dd HH:mm:ss",  
        timezone = "Asia/Seoul")  
    var createdAt: LocalDateTime? = LocalDateTime.now()  
            protected set  
  
    @LastModifiedDate  
    @JsonFormat(  
        shape = JsonFormat.Shape.STRING,  
        pattern = "yyyy-MM-dd HH:mm:ss",  
        timezone = "Asia/Seoul")  
    var modifiedAt: LocalDateTime? = LocalDateTime.now()  
            protected set  
}
```
