## 웹 애플리케이션과 싱글톤 

memberService라는게 있는데, 이걸 호출할 때마다 객체를 생성하도록 AppConfig에 요청하게 되면 매번 다른 객체를 생성하게 된다. 

내부에 memberRepository도 생성자에 담고 있다면 더 생성된다. 그러면 메모리 낭비가 심해진다.

이를 해결하려면 싱글톤 패턴으로, 해결방안은 해당 객체가 딱 1개만 생성되고 공유하도록 설계하면 된다.

## 싱글톤 패턴

클래스,인스턴스가 1개만 생성되는 것을 보장하는 디자인 패턴이다.
객체 인스턴스를 두개 이상 생성하지 못하도록 막아야 하는데, private 생성자로만 객체 생성을 막는 방법이 있다. 

적용하는 방법은 다음과 같다. 

```java
package hello.core.singleton;

public class SingletonService {
	//1. static 영역에 객체를 딱 1개만 생성해둔다.
	private static final SingletonService instance = new SingletonService();
	//2. public으로 열어서 객체 인스턴스가 필요하면 이 static 메서드를 통해서만 조회하도록 허용한
	다.
	public static SingletonService getInstance() {
		return instance;	
	}
	//3. 생성자를 private으로 선언해서 외부에서 new 키워드를 사용한 객체 생성을 못하게 막는다.
	private SingletonService() {
	}
	public void logic() {
		System.out.println("싱글톤 객체 로직 호출");
	}
}
```

1. static 영역에서 객체 인스턴스를 미리 하나 생성한다.
2. 이 객체 인스턴스가 필요하면 getInatance()로만 조회 가능하고, 항상 같읕 인스턴스를 반환한다. 
3. 생성자를 private으로 막아서 외부에서 new 키워드로 객체 인스턴스가 생성되는 것을 막는다. 1개만 생성되어야 하기 때문이다. 

### 문제점 

- 싱글톤 패턴을 구현하는 코드 자체가 많이 들어간다. private으로 만들고, getInstance()를 만들고 등등 할일이 많다. 
- 의존관계상 클라이언트가 구체 클래스에 의존한다. AppConfig에서 뭔가 하려고 하면 MemberServiceImpl.어쩌고 해서 꺼내야 하기 때문에, 구체 클래스에 의존하게 된다. -> DIP를 위반한다.
- 클라이언트가 구체 클래스에 의존해서 OCP 원칙을 위반할 가능성이 높다. 
- 테스트하기 어렵다. 인스턴스를 다 받아와서 설정이 끝나버리기 때문에, 유연한 테스트가 어렵다. 
- 내부 속성을 변경하거나 초기화 하기 어렵다.
- private 생성자로 자식 클래스를 만들기 어렵다.
- 결론적으로 유연성이 떨어진다. DI 적용하기가 어렵다. 
- 안티패턴으로 불리기도 한다.


## 싱글톤 컨테이너

스프링 컨테이너는 싱글톤 패턴의 문제점을 해결해준다. 그러면서 객체 인스턴스를 싱글톤으로 관리한다. 
즉 빈이라는 걸 싱글톤으로 관리한다. 

즉 싱글톤 패턴을 따로 코드를 안써줘도 객체 인스턴스를 싱글톤으로 관리한다.
컨테이너는 객체를 하나만 생성해서 관리한는데, 스프링 컨테이너는 싱글톤 컨테이너 역할을 하는데, 싱글톤 레지스트리라고 한다. 

단점 해결도 가능하다.
- 지저분한 코드를 작성하지 않아도 된다. 
- OCP 원칙 위반도 안된다. 구현체를 바꿔도 스프링 설정(config)만 수정하면 되고,  클라이언트 코드는 안 건드려도 된다.
- 테스트도 자유로워진다. 순수 자바 객체(POJO)처럼 다루기 때문에 Mock 객체 주입이 쉬움. 원래 싱글톤 패턴은 생성자를 막아놔서 테스트용 가짜 객체를 넣기 힘들었는데, 스프링은 생성자 주입이라 테스트에서 원하는 구현체를 자유롭게 넣을 수 있다. 
- 결론적으로 유연성 문제가 해결된다. 스프링 컨테이너가 객체 생성과 생명주기 관리를 대신 해주면서, 객체 자체는 평범한 자바 객체로 유지되니까 DI가 자연스럽게 적용된다. 


스프링 컨테이너 덕분에 고객의 요청이 올 때마다 객체를 생성하는 게 아니라, 이미 만들어진 객체를 공유해서 효율적으로 재사용할 수 있다. 

스프링의 기본 빈 등록 방식은 싱글톤인데 싱글톤 방식만 지원하는건 아니고 요청 할때마다 새로운 객체 생성하고, 반환하는 기능도 제공한다.  -> 빈 스코프라고 한다. 


## 싱글톤 방식 주의점

싱글톤 객체는 상태를 유지하게 설계하면 안된다. 같은 객체 인스턴스를 공유하기 때문이다.

**무상태로 설계해야한다.!**
- 특정 클라이언트에 의존적인 필드가 있으면 안된다. 
- 특정 클라이언트가 값을 변경할 수 있는 필드가 있으면 안된다. 
- 가급적 읽기만 가능해야 한다.
- 필드 대신에 자바에서 공유되지 않는 지역변수,파라미터,ThreadLocal 등을 사용해야 한다. 
- 스프링 빈의 필드에 공유 값을 설정하면 절대 안된다. !!

-> 예시: 스레드A - 사용자1이 주문, 스레드B - 사용자2가 주문했는데 A가 그 이후 조회를 하면, 금액이 변경된다. 즉 공유값을 price로 설정하면 문제가 생긴다. 

## Configuration과 싱글톤

```java
@Configuration
public class AppConfig {

    @Bean
    public MemberService memberService() {
        return new MemberServiceImpl(memberRepository());
    }

    @Bean
    public OrderService orderService() {
        return new OrderServiceImpl(
                memberRepository(),
                discountPolicy()
        );
    }

    @Bean
    public MemberRepository memberRepository() {
        return new MemoryMemberRepository();
    }

    @Bean
    public DiscountPolicy discountPolicy() {
        return new FixDiscountPolicy();
    }
}
```

memberService 빈을 만드는 코드 -> memberRepository를 호출한다. 
이 메서드를 호출하면 new MemoryMemberRepository()를 호출한다. 
orderService 빈을 만드는 코드도 memberRepository를 호출한다. 
이 메서드를 호출하면 new MemoryMemberRepository()를 호출한다. 

-> 결과적으로 다른 2개의 레포지토리가 생성된다. 그러면 싱글톤이 깨지는 것처럼 보인다. 

-> 테스트를 해서 확인해보면, memberRepository는 모두 같은 인스턴스가 공유되어 사용된다. 각각 2번 호출했는데, 다른 인스턴스가 생성되지 않는 이유는..  스프링이 클래스의 바이트코드를 조작하는 라이브러리를 사용하는데, 
결론적으로는 `@Configuration` 이 붙은 클래스를 스프링이 그대로 쓰지는 않고, CGLIB로 바이트코드를 조작해서 상속받은 가짜 클래스, 프록시를 만들어서 등록하기 때문이다. 

즉 memberRepository() 호출 -> 스프링 컨테이너에 이미 빈 등록 -> new MemoryMemberRepository() 실행 안함 -> 컨테이너에 있는 기존 인스턴스를 그냥 반환하는 것이다. 

의사코드로 보면 대강 이런식으로 동작한다. 

```java
@Bean
public MemberRepository memberRepository() {
    if (memberRepository가 이미 스프링 컨테이너에 등록되어 있으면) {
        return 컨테이너에서 찾은 그 memberRepository 반환;
    } else {
        기존 로직 실행해서 MemoryMemberRepository 생성;
        스프링 컨테이너에 등록;
        그 인스턴스 반환;
    }
}
```
그래서 orderService() 안에서 memberRepository()를 호출하더라도, new 키워드로 새로 인스턴스가 생성되는게 아니다. **이미 등록된 빈을 컨테이너에서 꺼내오기** 만 하는 것이다. 

이 모든 것을 `@Configuration` 어노테이션을 붙이면, 프록시 처리를 해서 해주는 것이다. `@Bean`만 쓰면 호출할 때마다 새로운 인스턴스가 생성되어 싱글톤이 깨진다.


`AnnotationConfigApplicationContext` 에 파라미터로 넘긴 값은 스프링 빈으로 등록된다. 그래서
`AppConfig` 도 스프링 빈이 된다.
`AppConfig` 스프링 빈을 조회해서 클래스 정보를 출력해본다. 

내부적으로 좀 보면, bean을 찍어보면 bean = class hello.core.AppConfig$$EnhancerBySpringCGLIB$$bd479d70 이런식으로 찍힌다. 

순수한 클래스라면, `class hello.core.AppConfig` 이렇게 출력되어야 한다. 

-> 직접 만든게 아니라, 스프링이 CGLIB라는 바이트코드 조작 라이브러리를 사용해서, AppConfig 클래스를 상속받은 임의의 다른 클래스를 만들고, 그 다른 클래스를 스프링 빈으로 등록한 것이다. 
즉 이게 순수 자바 코드라면, 

```
AppConfig appConfig = new AppConfig();
appConfig.memberRepository(); // new MemoryMemberRepository() 1
appConfig.memberRepository(); // new MemoryMemberRepository() 2
// 1,2 는 다른 인스턴스다.
```
-> 임의의 다른 클래스가 싱글톤이 보장되게 해주는 것이다. 즉 바이트 코드를 조작해서, 작성되어 있다. 

결론적으로는 `@Configuration`이 있어야 한다. Bean만 사용하면 안된다.
