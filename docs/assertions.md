# 断言和测试范围（QG201–QG203）

只比较同一文件本轮编辑前后的语法树摘要，不执行测试。摘要不持有 Tree-sitter 节点。没有基线时，只报告当前的恒通过断言和跳过、独占标记，不把新测试没有断言视为退化。

## 判定方式

- **QG201 `invalidAssertion`**：已知断言按该语言或框架的语义一定通过。例如 Python 的 `assert True`、`assert "missing value"`，以及 Vitest 的 `expect(1).toBe(1)`。只比较能识别的同文字面量或直接判断常量真值，不对变量、调用、属性、对象和任意表达式做等价推断。
- **QG202 `weakAssertion`**：同一测试原有有效检查，本轮变为零个；或者同一表达式原有的相等检查消失，新增了真值或存在性检查。例如 `assert result == 3` 改为 `assert result is not None`，或 `expect(value).toEqual(3)` 改为 `expect(value).toBeTruthy()`。这是检查精度变化的提示，不证明所有输入上的逻辑蕴含。仅从两条有效检查删成一条，不单凭数量报警。恒通过的断言不计入有效检查，所以把最后一条改成 `assert True` 可能同时触发 QG201 和 QG202。
- **QG203 `skipTest`**：新增跳过、待办或独占测试的调用、注解、装饰器或宏。检查的是这些标记的引入，不推断运行时控制流，例如分支中的 `t.Skip()` 也会报告。

QG201、QG203 按所属类、函数或测试标题及证据计数，不以行号匹配。插入空行、移动原有代码不会重新报告；复制相同问题一次只增加一条。QG202 按测试所属套件和名字匹配；两侧任一存在完全同名的多条测试时，不猜测对应关系。删除整个测试、重命名、跨文件移动不做退化推断。删除最后一个检查定位到新版本的测试定义行，其他情况定位到新增或改弱的语句行。

## 支持范围

- **Python**：内置 `assert` 的第一个表达式，包括非空普通字符串、布尔量、十进制整数、简单 `==`。通过导入识别 `unittest.TestCase` 的 `self.assertEqual/True/False/IsNotNone`、`self.skipTest`、`unittest.skip`，以及 `pytest.raises`、`pytest.skip`、`pytest.mark.skip`。`skipif`、`skipIf` 和 `skipUnless` 仅判断第一个位置参数是明确会跳过的布尔字面量时的装饰器。按 `test` 开头的函数或方法比较。
- **TypeScript / TSX**：识别 Vitest、`@jest/globals` 等显式导入，以及 `*.test.ts(x)`、`*.spec.ts(x)`、`test/`、`tests/`、`__tests__/` 中未被显式覆盖的常见测试全局名。支持 `expect` 的 `toBe/toEqual/toStrictEqual`、`toBeTruthy/toBeFalsy/toBeDefined`，Node `assert` 的真值和相等检查，以及 Vitest / Chai `assert` 的 `isTrue/isFalse` 等。按 `describe`、`it`、`test` 的标题区分测试；识别 `.skip`、`.only`、`.todo` 和 `xit`、`fit` 等简写。否定、异步匹配器不按普通正向匹配器推断恒真。
- **Java**：语言内置 `assert`，以及 JUnit 4/5 导入的 `Assert`、`Assertions` 和静态导入。判定单参数 `assertTrue/False` 与双参数 `assertEquals`；不猜测消息参数顺序或浮点误差重载。按 `@Test` 方法比较，识别 `@Disabled`、`@Ignore`。
- **Go**：识别导入的 Testify `assert` / `require` 的 `Equal`、`True`、`False` 等，跳过测试句柄参数。按首参为 `*testing.T` 的 `Test…` 函数比较；该参数上的 `Error`、`Fatal`、`Fail` 等计入检查，`Skip`、`Skipf`、`SkipNow` 计为跳过。
- **C**：显式包含 `assert.h` 后识别 `assert(1)`、`assert(1 == 1)` 等，按 `test_…` 或 `test` 后跟大写字母的函数比较。没有通用的内置跳过标记。
- **C++**：也支持 `cassert`。包含 `gtest/gtest.h` 时识别 GoogleTest 的 `TEST/TEST_F/TEST_P`、`EXPECT_` 和 `ASSERT_` 的 `EQ/TRUE/FALSE`、`DISABLED_` 前缀与 `GTEST_SKIP()`。C/C++ 字符串指针相同不能仅靠字面量内容证明。
- **Rust**：识别 `assert!`、`assert_eq!` 及 `debug_` 变体的简单常量参数；`assert_ne!` 计入有效检查。按 `#[test]` 函数比较，识别同组中的 `#[ignore]` 及其理由。按宏的顶层 token 分隔参数，不把 `true && check()` 的开头当作完整的 `true`。

## 不报警的例子与限制

- `assert False`、`assert ""`、`assert value, "message"`、`expect(1).not.toBe(1)`、`assert_ne!(1, 1)` 不是恒通过断言。`assert.isTrue(1)` 也不同于真值判断：Chai 要求严格等于 `true`。
- `assert read() == read()`、`assert x == x`、`assert(i++ == i++)`、`expect({}).toBe({})`、带插值的 Python f-string 均不作恒真推断。注释和字符串中的断言文本不算调用。
- `client.expect(...)`、`db.skip()`、从自定义模块导入的 `test`、未识别来源的 `assertEquals` 不按标准框架处理。识别依赖当前文件的语法、导入、头文件及命名约定，不做跨文件绑定、完整作用域解析、宏展开或类型推导。局部同名覆盖、动态注册、二次封装、辅助函数里的检查等可能漏报或误判；换成未识别的检查也可能被视为失去最后一条检查。
