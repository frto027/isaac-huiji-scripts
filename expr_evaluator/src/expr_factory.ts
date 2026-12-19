import { 
    AddExpr, AndExpr, AssignExpr, CompareExpr, ConstExpr, DivExpr, 
    Expr, FuncExpr, IntExpr, LbExpr, LgExpr, LnExpr, LogExpr, MathExpr, 
    MaxExpr, MinExpr, ModExpr, MulExpr, NegExpr, NotExpr, OrExpr, PowExpr, 
    RandomFloatExpr, RandomIntExpr, SelectExpr, SubExpr, Variable } from "./exprs";

let functionKeywords:Record<string, any> = {
    __proto__: null,
    // "floor":FloorExpr,
    "int":IntExpr,
    "max":MaxExpr,
    "min":MinExpr,
    "randFloat":RandomFloatExpr,
    "randInt":RandomIntExpr,
    "lg":LgExpr,
    "lb":LbExpr,
    "ln":LnExpr
}

MathExpr.ops.forEach(v=>{
    functionKeywords[v] = MathExpr
})

class ExprException{
    elem:Element
    msg:string
    constructor(elem:Element, msg:string){
        this.elem = elem
        this.msg = msg
    }
    toString(){
        return this.msg + ": " + this.elem
    }
}

interface fromMathResult{
    end_idx:number // next idx that needs read
}

export class ExprFactory{
    compareExprs:Array<{
        elem:Element,
        expr:CompareExpr
    }> = []

    fromMathML(math:Element, readAllCheck = true, init_idx = 0, result:fromMathResult|undefined = undefined):Expr{
        let me = this;
        var idx = init_idx
        function isOperator(e:Element){
            return e.tagName == "mo"
        }

        function next(){
            if(idx >= math.children.length)
                throw new ExprException(math, "need more child element")
            return math.children[idx++]
        }
        function hasMore(){
            return idx < math.children.length
        }
        function peek(){
            if(idx >= math.children.length)
                throw new ExprException(math, "no more element")
            return math.children[idx]
        }

        function tag(predict:string){
            return peek().tagName == predict
        }

        let mo_equal_maps:Record<string,string> = {
            __proto__:null as any,
            "*":"×∗⋅",
            "-":"−",
            ">=":"≥",
            "<=":"≤",
            "!=":"≠",
            "(":"⌊⌈",
            ")":"⌋⌉",
            "and":"且∧",
            "or":"或∨",
            "not":"非¬",
            "":'⁡' /* invisible character here */
        }
        function mo(predict:string){
            var e = peek();
            if(e.tagName == "mo"){
                return e.textContent == predict || (mo_equal_maps[predict] && mo_equal_maps[predict].indexOf(e.textContent) >= 0)
            }
            if(e.tagName == "mrow" && e.children.length == 1 && e.children[0].tagName == "mo"){
                return e.children[0].textContent == predict || (mo_equal_maps[predict] && mo_equal_maps[predict].indexOf(e.children[0].textContent) >= 0)
            }
            return false
        }

        function is_sub(ch:string){
            return ch == "-" || ch == "−"
        }
        function assert(predict:any, err:string){
            if(!predict) throw new ExprException(math, err)
        }
        function unreachable(err:string){throw new ExprException(math, err)}

        function isSingleValue(){
            if(tag("mi") && peek().textContent == "%")
                return false
            const singleValueTagNames = [
                "mi","mn","msubsup","msub","msup","mfrac","mrow","msqrt"
            ]

            if(tag("mi")){
                const txt = peek().textContent
                if(txt == "mod")
                    return false
                if(txt == "¬")
                    return false
                if(txt == "且" || txt == "或" || txt == "非")
                    return false
            }
            if(tag("mstyle") && peek().children.length == 1){
                //有时候内容会被包裹在一个mstyle里面
                return singleValueTagNames.indexOf(peek().children[0].tagName) >= 0
            }
            if(tag("mo") && functionKeywords[peek().textContent] != undefined)
                return true
            if(tag("mrow") && peek().children.length == 1 && peek().children[0].tagName == "mo")
                return false;//一个单独的/斜杠被包裹在mrow里，就是普通的除号
            return singleValueTagNames.indexOf(peek().tagName) >= 0
        }

        function readSingleValueExpr(tag:Element):Expr{
            if(tag.tagName == "mstyle" && tag.children.length == 1){
                return readSingleValueExpr(tag.children[0])
            }
            if(tag.tagName == "mo" && functionKeywords[tag.textContent] != undefined){
                return new Variable(tag.textContent,undefined)
            }

            if(tag.tagName == "mi"){
                let varName = tag.textContent||"?"
                let backup_idx = idx
                while(hasMore() && peek().tagName == "mi" && new RegExp("^[a-zA-Z0-9]$").exec(peek().textContent||"")){
                    varName += next().textContent || "?"
                }
                if(functionKeywords[varName])
                    return new Variable(varName, undefined)
                if(varName == "log"){
                    let r = new LogExpr("log")
                    r.addArgument(new ConstExpr(10))
                    return r
                }
                //关键词匹配失败，当作单个字母来做
                idx = backup_idx
                return new Variable(tag.textContent||"?", undefined)
            }
            if(tag.tagName == "mn"){
                return new ConstExpr(+(tag.textContent||NaN))
            }
            if(tag.tagName == "msubsup"){
                assert(tag.children[0].tagName == "mi" || tag.children[0].tagName == "mn", "not supported")
                if(tag.children[2].tagName == "mo" && !is_sub((tag.children[2].textContent || "-")[0]) && !(new RegExp("^[0-9].*$").exec(tag.children[2].textContent || "0"))){
                    //角标特判，右上角标为变量名
                    return new Variable((tag.children[0].textContent || "?") + "^" + (tag.children[2].textContent || "?"), "{" + (tag.children[1].textContent || "?") + "}");
                }
                if(tag.children[1].tagName == "mrow"){
                    //手动处理下标为_{xxx}的情况
                    let v = new Variable(tag.children[0].textContent||"?", "{" + (tag.children[1].textContent||"?") + "}")
                    let p = readSingleValueExpr(tag.children[2])
                    return new PowExpr(v,p)
                }
                assert(tag.children[1].tagName == "mi" || tag.children[1].tagName == "mn", "not supported")
                let v = new Variable(tag.children[0].textContent||"?", "{" + (tag.children[1].textContent||"?") + "}")
                let p = readSingleValueExpr(tag.children[2])
                return new PowExpr(v,p)
            }
            if(tag.tagName == "msub"){
                if(tag.children.length == 2 && tag.children[0].tagName == "mi" && tag.children[0].textContent == "log"){
                    //log_x(y)
                    let base = readSingleValueExpr(tag.children[1])
                    let ret = new LogExpr("log")
                    ret.addArgument(base)
                    return ret /* Fix ret in the future */
                }
                assert(tag.children[0].tagName == "mi" || tag.children[0].tagName == "mn", "not supported")
                if(tag.children[1].tagName == "mrow"){
                    //手动处理下标为_{xxx}的情况
                    return new Variable(tag.children[0].textContent||"?", "{" + (tag.children[1].textContent||"?") + "}")
                }
                assert(tag.children[1].tagName == "mi" || tag.children[1].tagName == "mn", "not supported")
                return new Variable(tag.children[0].textContent||"?", tag.children[1].textContent||"?")
            }
            if(tag.tagName == "msup"){
                if(tag.children[1].tagName == "mo" && !is_sub((tag.children[1].textContent || "-")[0]) && !(new RegExp("^[0-9].*$").exec(tag.children[1].textContent || "0"))){
                    //角标特判，右上角标为变量名
                    return new Variable((tag.children[0].textContent || "?") + "^" + (tag.children[1].textContent || "?"), undefined);
                }
                let v = readSingleValueExpr(tag.children[0])
                let p = readSingleValueExpr(tag.children[1])
                return new PowExpr(v,p)
            }
            if(tag.tagName == "mfrac"){
                let u= readSingleValueExpr(tag.children[0])
                let d = readSingleValueExpr(tag.children[1])
                return new DivExpr(u,d)
            }
            if(tag.tagName == "mrow"){
                if(tag.children.length == 3 &&
                    tag.children[0].tagName == "mo" && tag.children[0].textContent == "{" &&
                    tag.children[1].tagName == "mtable" &&
                    tag.children[2].tagName == "mo"){
                        //单个大括号，带条件连列
                        let table = tag.children[1]
                        let r = new SelectExpr()
                        for(let i=0;i<table.children.length;i++){
                            let mtr = table.children[i]
                            assert(mtr.tagName == "mtr", "invalid table line inside select quote")
                            assert(mtr.children.length == 2, "we need 2 children in one raw inside select quote")
                            let value = mtr.children[0]
                            let cond = mtr.children[1]
                            assert(value.tagName == "mtd" && cond.tagName == "mtd", "invalid tag name inside select quote(need mtd)")
                            let valueExpr = me.fromMathML(value)
                            let condExpr = me.fromMathML(cond)
                            r.items.push({
                                cond:condExpr,
                                value:valueExpr
                            })
                        }
                        return r
                    }
                if(tag.children.length == 2 && tag.children[1].tagName == "mstyle" &&
                    tag.children[1].children.length == 1
                ){
                    //一对不存在的大括号的情况
                    return me.fromMathML(tag.children[1].children[0])
                }
                // \dfrac{1}{\max\left(1,10 - \left\lfloor\dfrac{P_{幸运} }{3}\right\rfloor \right)
                if(tag.children.length == 2 && tag.children[0].tagName == "mo" && functionKeywords[tag.children[0].textContent]){
                    //this is a function call
                    let func:typeof FuncExpr = functionKeywords[tag.children[0].textContent]
                    let funcarg = tag.children[1]
                    let r = new func(tag.children[0].textContent)
                    if(funcarg.tagName == "mrow"){
                        let status : fromMathResult = {
                            end_idx: 0
                        }

                        let arg_mo = (x:string)=>{
                            if(status.end_idx >= funcarg.children.length)
                                return false
                            let e = funcarg.children[status.end_idx]
                            if(e.tagName != "mo")
                                return false
                            if(e.textContent == x)
                                return true
                            if(mo_equal_maps[x] && mo_equal_maps[x].indexOf(e.textContent) >= 0)
                                return true
                            return false
                        }

                        assert(arg_mo("("), "( needed")
                        status.end_idx++
                        if(arg_mo(")")){
                            assert(status.end_idx + 1 == funcarg.children.length, "some elements is not read")
                        }else{
                            while(true){
                                let expr = me.fromMathML(funcarg, false, status.end_idx, status)
                                r.addArgument(expr)
                                if(arg_mo(")")){
                                    assert(status.end_idx + 1 == funcarg.children.length, "some elements is not read")
                                    break
                                }
                                assert(arg_mo(","), "next argument expected")
                                status.end_idx++
                            }    
                        }
                    }else{
                        r.addArgument(readSingleValueExpr(funcarg))
                    }
                    return r
                }
                return me.fromMathML(tag)
            }
            if(tag.tagName == "msqrt"){
                let body = me.fromMathML(tag)
                let r = new MathExpr("sqrt")
                r.addArgument(body)
                return r
            }
            unreachable("unknown value")
            return new Expr()
        }

        function skipEmpties(){
            while(hasMore() && (
                mo("") ||
                /*
                <mstyle scriptlevel="0">
                    <mspace width="0.167em"></mspace>
                </mstyle>
                */
                (peek().tagName == "mstyle" && peek().children.length == 1 && peek().children[0].tagName == "mspace") ||
                peek().tagName == "mspace"
            ))
                next()
        }

        function readSingleValue():Expr{

            let ret = readSingleValueExpr(next())
            skipEmpties();

            function readFunctionArguments(funcret:FuncExpr){
                assert(mo("("), "'(' expected")
                next()
                if(mo(")"))
                    return
                funcret.addArgument(readValue(false))
                while(!mo(")")){
                    if(funcret.exprs.length > 0){
                        assert(mo(","), "invalid argument seperator")
                        next()    
                    }
                    funcret.addArgument(readValue(false))
                }
                next()
            }

            // handle function
            if(ret.isVariableExpr() && functionKeywords[ret.toString()] && hasMore() &&mo("(")){
                let func:typeof FuncExpr = functionKeywords[ret.toString()]
                let funcret = new func(ret.toString())
                readFunctionArguments(funcret)
                return funcret
            }
            //handle log function argument
            if(ret.toLogExpr()){
                if(hasMore() && mo("(")){
                    readFunctionArguments(ret.toLogExpr()!)
                    return ret    
                }
                if(hasMore()){
                    ret.toLogExpr()!.addArgument(readValue(false, 500 /* ADD_SUB */))
                    return ret
                }
            }

            return ret
        }
        function readValue(readAllCheck = true, priority = -1):Expr{
            const P_UNARY           = 1000
            const P_MUL             = 700
            const P_ADDSUB          = 500
            const P_MOD             = 150
            const P_CMP_OR_EQUALS   = 100

            const P_NOT             = 60
            const P_AND             = 50
            const P_OR              = 40

            const P_RIGHT_ARROW     = 30
            let first :Expr | undefined = undefined

            while(true){
                skipEmpties();

                if(!hasMore()){
                    assert(first != undefined, "no value was readed")
                    return first!
                }
                if(isSingleValue()){
                    if(first == undefined){
                        first = readSingleValue()
                    }else if(priority < P_MUL){
                        first = new MulExpr(first, readSingleValue())
                    }else{
                        return first
                    }
                }else if(mo("(")){
                    if(first == undefined){
                        //read it
                    }else if(priority > P_MUL){
                        return first
                    }
                    let beg = next().textContent
                    let result = readValue(false)
                    assert(mo(")"), "quote not closed")
                    let end = next().textContent
                    if(beg == "⌊"){
                        assert(end == "⌋", "floor quote not closed")
                        let r = new MathExpr("floor")
                        r.addArgument(result)
                        return r
                    }
                    if(beg == "⌈"){
                        assert(end == "⌉", "ceil quote not closed")
                        let r = new MathExpr("ceil")
                        r.addArgument(result)
                        return r
                    }
                    if(first == undefined)
                        first = result
                    else
                        first = new MulExpr(first, result)
                }else if(mo("-")){
                    if(first == undefined){
                        next()
                        first = new NegExpr(readValue(false, P_UNARY))
                    }else if(priority < P_ADDSUB){
                        next()
                        first = new SubExpr(first, readValue(false, P_ADDSUB))
                    }else{
                        return first
                    }
                }else if(mo("not") || 
                    (tag("mi") && (
                        peek().textContent == "¬" || 
                        peek().textContent == "非"
                    ) )
                ){
                    if(first == undefined){
                        next()
                        first = new NotExpr(readValue(false, P_NOT))
                    }else{
                        return first
                    }
                }else if(mo("+")){
                    if(first == undefined){
                        next()
                        first = readValue(false, P_ADDSUB)
                    }else if(priority < P_ADDSUB){
                        next()
                        first = new AddExpr(first, readValue(false, P_ADDSUB))
                    }else{
                        return first
                    }
                }else if(mo("*")){
                    assert(first != undefined, "* can't be the first operator")
                    if(priority < P_MUL){
                        next()
                        first = new MulExpr(first!, readValue(false, P_MUL))
                    }else{
                        return first!
                    }
                }else if(mo("/")){
                    assert(first != undefined, "/ can't be the first operator")
                    if(priority < P_MUL){
                        next()
                        first = new DivExpr(first!, readValue(false, P_MUL))
                    }else{
                        return first!
                    }
                }else if(mo("→")){
                    assert(first != undefined, "'right arrow' can't be the first operator")
                    if(priority < P_RIGHT_ARROW){
                        next()
                        first = new OrExpr(new NotExpr(first!), readValue(false, P_RIGHT_ARROW))
                    }else{
                        return first!
                    }
                }else if(mo("and") || (tag("mi") && peek().textContent == "且")){
                    assert(first != undefined, "'and' can't be the first operator")
                    if(priority < P_AND){
                        next()
                        first = new AndExpr(first!, readValue(false, P_AND))
                    }else{
                        return first!
                    }
                }else if(mo("or") || (tag("mi") && peek().textContent == "或")){
                    assert(first != undefined, "'or' can't be the first operator")
                    if(priority < P_OR){
                        next()
                        first = new OrExpr(first!, readValue(false, P_OR))
                    }else{
                        return first!
                    }
                }else if(mo("mod") || (peek().tagName == "mi" && peek().textContent == "mod")) {
                    if(priority < P_MOD){
                        next()
                        first = new ModExpr(first!, readValue(false, P_MOD))
                    }else{
                        return first!
                    }
                } else if(peek().tagName == "mi" && peek().textContent == "%"){
                    if(priority < P_MUL){
                        next()
                        first = new DivExpr(first!, new ConstExpr(100))
                    }else{
                        return first!
                    }
                }else if(mo("=")){
                    if(priority <= P_CMP_OR_EQUALS){
                        next()
                        first = new AssignExpr(first!, readValue(false, P_CMP_OR_EQUALS))
                    }else{
                        return first!
                    }
                }else{
                    //handle all compares
                    let something_happened = false
                    for(let i=0;i<CompareExpr.ops.length;i++){
                        if(mo(CompareExpr.ops[i])){
                            if(priority <= P_CMP_OR_EQUALS){
                                let elem = next()
                                first = new CompareExpr(first!, readValue(false, P_CMP_OR_EQUALS), CompareExpr.ops[i])
                                me.compareExprs.push({
                                    elem : elem,
                                    expr : first as CompareExpr
                                })
                                something_happened = true
                                break
                            }else{
                                return first!
                            }
                        }
                    }
                    if(something_happened){
                        continue
                    }else{
                        assert(!readAllCheck || !hasMore(), "unknown ops")
                        assert(first != undefined, "nothing was read")
                        return first!
                    }
                }
            }
        }
        let ret = readValue(readAllCheck)
        if(result){
            result.end_idx = idx
        }
        return ret
    }
}