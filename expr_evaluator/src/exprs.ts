import { displayDebugMessage } from "./eval";

export enum VarUpdateType{
    NEW,CHANGED,NOT_CHANGED
}

export interface CompareExprLike{
    cmpResult? : boolean
}

export interface LogicExprAssertResultCallbacks{
    anything_changed(varname:string, result:boolean):void
    assert_failed():void
}

export interface LogicExprLike{
    assert_result(result:boolean, callbacks:LogicExprAssertResultCallbacks):void
}

export function condAnd(cond1:undefined|boolean, cond2:undefined|boolean):undefined|boolean{
    if(cond1 == undefined)
        return cond2
    if(cond2 == undefined)
        return cond1
    return cond1 && cond2
}

export class ExprContext{
    static ctx:ExprContext = new ExprContext()

    changed = false

    vars:Map<string,number> = new Map()

    logicVarNames:Set<string> = new Set()

    rndFloatExprValues: Map<number,number> = new Map()
    rndIntExprValues: Map<number,number> = new Map()

    changedCallback:((name:string, value:number, changed:VarUpdateType)=>void)|undefined = undefined
    compareResultCallback: ((expr:CompareExprLike, result:boolean)=>void) | undefined = undefined

    has(name:string):boolean{
        return this.vars.has(name)
    }
    get(name:string):number{
        if(this.has(name))
            return this.vars.get(name)!
        return NaN
    }
    set(name:string, value:number){
        if(this.vars.has(name)){
            let v = this.vars.get(name) || value
            if(v == v && value == value && Math.abs(v - value) > 0.0000001){
                this.changed = true
                // console.log(name, ":", this.vars.get(name), "=>", value)
                if(this.changedCallback)this.changedCallback(name,value, VarUpdateType.CHANGED)
            }else{
                if(this.changedCallback)this.changedCallback(name,value,VarUpdateType.NOT_CHANGED)
            }
        }else{
            this.changed = true
            if(this.changedCallback)this.changedCallback(name,value,VarUpdateType.NEW)
        }
        this.vars.set(name, value)
    }
    reset(){
        this.vars = new Map()
        this.rndFloatExprValues = new Map()
        this.rndIntExprValues = new Map()
    }
}


export class Expr{
    hasResult():boolean{
        return false
    }
    result():number{
        return NaN
    }
    equal_to(result:number){
    }

    visit(func: (e:Expr)=>void){
    }

    toString(){
        return "<expr>"
    }

    isVariableExpr(){
        return false
    }

    toAssignExpr():AssignExpr|undefined{
        return undefined
    }
    toSelectExpr():SelectExpr|undefined{
        return undefined
    }
    toLogExpr():LogExpr|undefined{
        return undefined
    }

    toLogicExprLike():LogicExprLike|undefined{
        return undefined
    }

    suggestUseAsLogic():boolean{
        return false
    }
}
export class ConstExpr extends Expr{
    val:number
    constructor(val:number){
        super()
        this.val = val
    }
    hasResult(): boolean {
        return true
    }
    result(): number {
        return this.val
    }
    toString(): string {
        return "" + this.val + ""
    }
}
export class Variable extends Expr{
    name: string
    sub: string|undefined

    cmpResult?: boolean
    constructor(name:string, sub:string|undefined){
        super()
        this.name = name
        this.sub = sub
    }

    hasResult(): boolean {
        return ExprContext.ctx.has(this.toString())
    }
    result(): number {
        if(ExprContext.ctx.logicVarNames.has(this.toString())){
            this.cmpResult = Math.abs(ExprContext.ctx.get(this.toString())) > 0.5
            if(ExprContext.ctx.compareResultCallback)
                ExprContext.ctx.compareResultCallback(this, this.cmpResult)
        }
        return ExprContext.ctx.get(this.toString())
    }
    equal_to(result: number): void {
        ExprContext.ctx.set(this.toString(), result)
    }

    toString(): string {
        if(this.sub) return "" + this.name + "_" + this.sub
        return "" + this.name
    }

    isVariableExpr(): boolean {
        return true
    }

    toLogicExprLike(): LogicExprLike | undefined {
        return this
    }
    assert_result(result:boolean, callbacks:LogicExprAssertResultCallbacks){
        callbacks.anything_changed(this.toString(), result)
        ExprContext.ctx.set(this.toString(), result ? 1 : 0)
        if(displayDebugMessage() && !ExprContext.ctx.logicVarNames.has(this.toString()))
            console.log(this.toString() + " 被标注为逻辑变量，因为被某个逻辑断言直接或间接赋值")
        ExprContext.ctx.logicVarNames.add(this.toString())
    }

    suggestUseAsLogic(): boolean {
        return ExprContext.ctx.logicVarNames.has(this.toString())
    }

}

export class BinaryExpr extends Expr{
    left:Expr
    right:Expr
    op:string
    constructor(left:Expr,right:Expr,op:string){
        super()
        this.left = left
        this.right = right
        this.op = op
    }
    hasResult(): boolean {
        return this.left.hasResult() && this.right.hasResult()
    }
    visit(func: (e: Expr) => void): void {
        func(this.left)
        func(this.right)
    }
    toString(): string {
        return "(" + this.left.toString() + this.op + this.right.toString() + ")"
    }
}

export class BinaryLogicExpr extends BinaryExpr{
    cmpResult : boolean | undefined = undefined
    constructor(left:Expr,right:Expr,op:string){
        super(left, right, op)
    }
    result(): number {
        let oldCallback = ExprContext.ctx.compareResultCallback
        let L:boolean|undefined = undefined,R:boolean|undefined = undefined
        ExprContext.ctx.compareResultCallback = (e,r)=>{ L = condAnd(L, r)}
        let Lresult = this.left.result()
        ExprContext.ctx.compareResultCallback = (e,r)=>{ R = condAnd(R, r)}
        let Rresult = this.right.result()
        ExprContext.ctx.compareResultCallback = oldCallback

        if(L==undefined)
            L = Math.abs(Lresult) > 0.5
        if(R == undefined)
            R = Math.abs(Rresult) > 0.5

        this.cmpResult = this.logicResult(L,R)
        if(ExprContext.ctx.compareResultCallback){
            ExprContext.ctx.compareResultCallback(this, this.cmpResult)
        }
        return this.cmpResult ? 1 : 0
    }
    logicResult(L:boolean, R:boolean):boolean{
        return false
    }

    toLogicExprLike(): LogicExprLike | undefined {
        return this
    }

    assert_result(result:boolean, assert_result_callback:LogicExprAssertResultCallbacks){
        let oldCallback = ExprContext.ctx.compareResultCallback
        let L:boolean|undefined = undefined,R:boolean|undefined = undefined
        ExprContext.ctx.compareResultCallback = (e,r)=>{ L = condAnd(L,r)}
        if(this.left.hasResult()){
            let Lresult = this.left.result()
            if(L==undefined)
                L = Math.abs(Lresult) > 0.5
        }
        ExprContext.ctx.compareResultCallback = (e,r)=>{ R = condAnd(R,r)}
        if(this.right.hasResult()){
            let Rresult = this.right.result()
            if(R == undefined)
                R = Math.abs(Rresult) > 0.5    
        }
        ExprContext.ctx.compareResultCallback = oldCallback

        this._assert_result(L, R, result, assert_result_callback)
    }

    _assert_result(L:boolean|undefined, R:boolean|undefined, result:boolean, assert_result_callback:LogicExprAssertResultCallbacks){
    }

    suggestUseAsLogic(): boolean {
        return true
    }
}
export class AndExpr extends BinaryLogicExpr{
    constructor(left:Expr,right:Expr){
        super(left, right, "[and]")
    }
    logicResult(L: boolean, R: boolean): boolean {
        return L && R
    }
    _assert_result(L: boolean | undefined, R: boolean | undefined, result: boolean, assert_result_callback:LogicExprAssertResultCallbacks): void {
        if(result){
            if(L != undefined && !L)
                assert_result_callback.assert_failed()
            else if(R != undefined && !R)
                assert_result_callback.assert_failed()
            else{
                if(L == undefined)
                    this.left.toLogicExprLike()?.assert_result(true, assert_result_callback)
                if(R == undefined)
                    this.right.toLogicExprLike()?.assert_result(true, assert_result_callback)
            }
        }else{
            if(L != undefined && R != undefined){
                if(L && R){
                    assert_result_callback.assert_failed()
                }
            }else if(L != undefined && R == undefined){
                if(L){
                    this.right.toLogicExprLike()?.assert_result(false, assert_result_callback)
                }
            }else if(L == undefined && R != undefined){
                if(R){
                    this.left.toLogicExprLike()?.assert_result(false, assert_result_callback)
                }
            }
        }
    }
}
export class OrExpr extends BinaryLogicExpr{
    constructor(left:Expr,right:Expr){
        super(left, right, "[or]")
    }
    logicResult(L: boolean, R: boolean): boolean {
        return L || R
    }

    _assert_result(L: boolean | undefined, R: boolean | undefined, result: boolean, assert_result_callback: LogicExprAssertResultCallbacks): void {
        if(result){
            if(L != undefined && R != undefined){
                if(L || R){

                }else{
                    assert_result_callback.assert_failed()
                }
            }else if(L != undefined && R == undefined){
                if(L){

                }else{
                    this.right.toLogicExprLike()?.assert_result(true, assert_result_callback)
                }
            }else if(L == undefined && R != undefined){
                if(R){

                }else{
                    this.left.toLogicExprLike()?.assert_result(true, assert_result_callback)
                }
            }
        }else{
            if(L != undefined && L)
                assert_result_callback.assert_failed()
            else if(R != undefined && R)
                assert_result_callback.assert_failed()
            else{
                if(L == undefined)
                    this.left.toLogicExprLike()?.assert_result(false, assert_result_callback)
                if(R == undefined)
                    this.right.toLogicExprLike()?.assert_result(false, assert_result_callback)
            }
        }
    }
}
export class AssignExpr extends BinaryExpr{
    cmpResult : boolean|undefined = undefined
    canBeCmp : boolean = true
    onlyLogicAssign : boolean = false

    constructor(left:Expr,right:Expr){
        super(left,right, "=")
    }
    hasResult(): boolean {
        if(this.onlyLogicAssign)
            return this.right.hasResult() && this.left.hasResult()
        return this.right.hasResult() || this.left.hasResult()
    }
    result(): number {
        //side effect
        this.cmpResult = undefined
        let rresult = this.right.hasResult()
        let lresult = this.left.hasResult()
        if(this.canBeCmp && rresult && lresult){
            let r = this.right.result()
            let l = this.left.result()
            this.cmpResult = Math.abs(l-r) < 0.0000001
            if(ExprContext.ctx.compareResultCallback){
                ExprContext.ctx.compareResultCallback(this, this.cmpResult)
            }    
            return l
        }
        if(rresult){
            let result = this.right.result()
            this.left.equal_to(result)
            return result
        }else if(lresult){
            let result = this.left.result()
            this.right.equal_to(result)
            return result
        }
        return NaN
    }
    equal_to(result: number): void {
        this.right.equal_to(result)
        this.left.equal_to(result)
    }

    toAssignExpr(): AssignExpr | undefined {
        return this
    }

    toLogicExprLike(): LogicExprLike | undefined {
        if(this.canBeCmp)
            return this
        return undefined
    }
    assert_result(result:boolean, assert_result_callback:LogicExprAssertResultCallbacks){
        let hasL = this.left.hasResult()
        let hasR = this.right.hasResult()
        if(hasL && hasR){
            let is_equal = Math.abs(this.left.result() - this.right.result()) < 0.0000001
            if(result != is_equal){
                assert_result_callback.assert_failed()
            }
        }
        else if(hasL &&!hasR){
            if(result){
                this.right.equal_to(this.left.result())
            }
        }else if(hasR && !hasL){
            if(result){
                this.left.equal_to(this.right.result())
            }
        }
    }

}

export class CompareExpr extends BinaryExpr{
    static ops = [">","<", ">=","<=", "!="]
    cmpResult : boolean|undefined = undefined

    result(): number {
        let L = this.left.result()
        let R = this.right.result()
        if(this.op == ">"){
            this.cmpResult = L > R
        }
        if(this.op == "<"){
            this.cmpResult = L < R
        }
        if(this.op == ">="){
            this.cmpResult = L >= R
        }
        if(this.op == "<="){
            this.cmpResult = L <= R
        }
        if(this.op == "!="){
            this.cmpResult = Math.abs(L-R) >= 0.0000001
        }
        if(ExprContext.ctx.compareResultCallback){
            ExprContext.ctx.compareResultCallback(this, !!this.cmpResult)
        }
        return L
    }

    toLogicExprLike(): LogicExprLike | undefined {
        if(this.op == "!=")
            return this
        return undefined
    }
    assert_result(result:boolean, assert_result_callback:LogicExprAssertResultCallbacks){
        let hasL = this.left.hasResult()
        let hasR = this.right.hasResult()
        if(hasL && hasR){
            let is_equal = Math.abs(this.left.result() - this.right.result()) < 0.0000001
            if(result == is_equal){
                assert_result_callback.assert_failed()
            }
        }
        else if(hasL &&!hasR){
            if(!result){
                this.right.equal_to(this.left.result())
            }
        }else if(hasR && !hasL){
            if(!result){
                this.left.equal_to(this.right.result())
            }
        }
    }
}


export class AddExpr extends BinaryExpr{
    constructor(left:Expr,right:Expr){
        super(left,right, "+")
    }
    result(): number {
        return this.left.result() + this.right.result()
    }
    equal_to(result: number): void {
        let hasL = this.left.hasResult()
        let hasR = this.right.hasResult()
        if(!hasL && hasR){
            this.left.equal_to(result - this.right.result())
        }else if(!hasR && hasL){
            this.right.equal_to(result - this.left.result())
        }
    }
}
export class SubExpr extends BinaryExpr{
    constructor(left:Expr,right:Expr){
        super(left,right, "-")
    }
    result(): number {
        return this.left.result() - this.right.result()
    }
    equal_to(result: number): void {
        let hasL = this.left.hasResult()
        let hasR = this.right.hasResult()
        if(!hasL && hasR){
            this.left.equal_to(result + this.right.result())
        }else if(!hasR && hasL){
            this.right.equal_to(this.left.result() - result)
        }
    }
}

export class MulExpr extends BinaryExpr{
    constructor(left:Expr,right:Expr){
        super(left,right, "*")
    }
    result(): number {
        return this.left.result() * this.right.result()
    }
    equal_to(result: number): void {
        let hasL = this.left.hasResult()
        let hasR = this.right.hasResult()
        if(!hasL && hasR){
            this.left.equal_to(result / this.right.result())
        }else if(!hasR && hasL){
            this.right.equal_to(result / this.left.result())
        }
    }
}

export class DivExpr extends BinaryExpr{
    constructor(left:Expr,right:Expr){
        super(left,right, "/")
    }
    result(): number {
        return this.left.result() / this.right.result()
    }
    equal_to(result: number): void {
        let hasL = this.left.hasResult()
        let hasR = this.right.hasResult()
        if(!hasL && hasR){
            this.left.equal_to(result * this.right.result())
        }else if(!hasR && hasL){
            this.right.equal_to(this.left.result() / result)
        }
    }
}

export class ModExpr extends BinaryExpr{
    constructor(left:Expr,right:Expr){
        super(left,right, "[mod]")
    }
    result(): number {
        return this.left.result() % this.right.result()
    }
    equal_to(result: number): void {
        // mod运算不支持反推
        // let hasL = this.left.hasResult()
        // let hasR = this.right.hasResult()
        // //
        // if(!hasL && hasR){
        //     this.left.equal_to(result)
        // }else if(!hasR && hasL){
        //     this.right.equal_to(this.left.result() / result)
        // }
    }
}

export class PowExpr extends BinaryExpr{
    constructor(left:Expr,right:Expr){
        super(left,right, "^")
    }
    result(): number {
        return Math.pow(this.left.result(), this.right.result())
    }
    equal_to(result: number): void {
        let hasL = this.left.hasResult()
        let hasR = this.right.hasResult()
        //L^R = result
        //Rlog(L) = log(result)
        //we add a condition here that L > 0
        if(!hasL && hasR){
            this.left.equal_to(Math.pow(result, 1/this.right.result()))
        }else if(!hasR && hasL){
            this.right.equal_to(Math.log(result)/Math.log(this.left.result()))
        }
    }
}

export class UnaryExpr extends Expr{
    expr:Expr
    op:string
    constructor(expr:Expr, op:string){
        super()
        this.expr = expr
        this.op = op
    }
    hasResult(): boolean {
        return this.expr.hasResult()
    }
    visit(func: (e: Expr) => void): void {
        func(this.expr)
    }
    toString(): string {
        return "(" + this.op + "(" + this.expr.toString() + "))"
    }
}
export class UnaryLogicExpr extends UnaryExpr{
    cmpResult : boolean | undefined = undefined
    constructor(expr:Expr,op:string){
        super(expr, op)
    }
    result(): number {
        let oldCallback = ExprContext.ctx.compareResultCallback
        let L:boolean|undefined = undefined
        ExprContext.ctx.compareResultCallback = (e,r)=>{ L = condAnd(L,r)}
        let R = this.expr.result()
        ExprContext.ctx.compareResultCallback = oldCallback

        if(L == undefined)
            L = Math.abs(R) > 0.5

        this.cmpResult = this.logicResult(L)
        if(ExprContext.ctx.compareResultCallback){
            ExprContext.ctx.compareResultCallback(this, this.cmpResult)
        }
        return this.cmpResult ? 1 : 0
    }
    logicResult(L:boolean):boolean{
        return false
    }

    toLogicExprLike(): LogicExprLike | undefined {
        return this
    }

    assert_result(result:boolean, assert_result_callback:LogicExprAssertResultCallbacks){
        let oldCallback = ExprContext.ctx.compareResultCallback
        let L:boolean|undefined = undefined
        ExprContext.ctx.compareResultCallback = (e,r)=>{ L = condAnd(L,r)}
        if(this.expr.hasResult()){
            let Lresult = this.expr.result()
            if(L==undefined)
                L = Math.abs(Lresult) > 0.5
        }
        ExprContext.ctx.compareResultCallback = oldCallback

        this._assert_result(L, result, assert_result_callback)
    }

    _assert_result(L:boolean|undefined, result:boolean, assert_result_callback:LogicExprAssertResultCallbacks){
    }

    suggestUseAsLogic(): boolean {
        return true
    }
}
export class NotExpr extends UnaryLogicExpr{
    constructor(expr:Expr){
        super(expr, "[not]")
    }
    logicResult(L: boolean): boolean {
        return !L
    }

    _assert_result(L: boolean | undefined, result: boolean, assert_result_callback: LogicExprAssertResultCallbacks): void {
        if(L && L == result)
            assert_result_callback.assert_failed()
        else if(L == undefined){
            this.expr.toLogicExprLike()?.assert_result(!result, assert_result_callback)
        }
    }
}

export class NegExpr extends UnaryExpr{
    constructor(expr:Expr){
        super(expr,"-")
    }
    result(): number {
        return -this.expr.result()
    }
    equal_to(result: number): void {
        this.expr.equal_to(-result)
    }
}

export class FuncExpr extends Expr{
    name:string
    exprs:Array<Expr>
    constructor(name:string){
        super()
        this.name = name
        this.exprs = []
    }

    addArgument(expr:Expr){
        this.exprs.push(expr)
    }

    hasResult(): boolean {
        for(let i=0;i<this.exprs.length;i++){
            if(!this.exprs[i].hasResult())
                return false
        }
        return true
    }
    visit(func: (e: Expr) => void): void {
        for(let i=0;i<this.exprs.length;i++)
            func(this.exprs[i])
    }
    toString(): string {
        let ret = this.name + "("
        for(let i=0;i<this.exprs.length;i++){
            if(i > 0)
                ret += ", "
            ret += this.exprs[i].toString()
        }
        ret += ")"
        return ret
    }
}

export // class FloorExpr extends FuncExpr{
//     result(): number {
//         return Math.floor(this.exprs[0]?.result() ?? NaN)
//     }
// }

interface SelectExprItem{
    value:Expr
    cond:Expr
}
//表达式带条件连列
export class SelectExpr extends Expr{
    items:Array<SelectExprItem> = []
    hasResult(): boolean {
        for(let i=0;i<this.items.length;i++){
            if(!this.items[i].value.hasResult())
                return false
            if(!this.items[i].cond.hasResult())
                return false            
        }
        return true
    }
    result(): number {
        for(let i=0;i<this.items.length;i++){
            let oldCallback = ExprContext.ctx.compareResultCallback
            let cond:boolean|undefined = undefined
            ExprContext.ctx.compareResultCallback = function(expr, result){
                cond = condAnd(cond, result)
            }
            let condResult = this.items[i].cond.result()
            if(cond == undefined)
                cond = Math.abs(condResult) > 0.5
            ExprContext.ctx.compareResultCallback = oldCallback
            if(cond){
                return this.items[i].value.result()
            }
        }
        return NaN
    }
    visit(func: (e: Expr) => void): void {
        for(let i=0;i<this.items.length;i++){
            func(this.items[i].cond)
            func(this.items[i].value)
        }
    }
    toString(): string {
        let r = "{"
        for(let i=0;i<this.items.length;i++){
            r +="[if:" + this.items[i].cond.toString() + ",then:"
            r += this.items[i].value.toString() + "]"
        }
        r += "}"
        return r
    }
    toSelectExpr(): SelectExpr | undefined {
        return this
    }
}

export class MathExpr extends FuncExpr{
    static ops = new Set(["ceil","floor","abs","sin","cos","tan","sqrt"])
    result(): number {
        if(MathExpr.ops.has(this.name)){
            return (Math as any)[this.name](this.exprs[0]?.result() ?? NaN)
        }
        return NaN
    }
}

export class LgExpr extends FuncExpr{
    result(): number {
        return Math.log10(this.exprs[0]?.result() ?? NaN)
    }
}
export class LbExpr extends FuncExpr{
    result(): number {
        return Math.log2(this.exprs[0]?.result() ?? NaN)
    }
}
export class LnExpr extends FuncExpr{
    result(): number {
        return Math.log(this.exprs[0]?.result() ?? NaN)
    }
}
export class LogExpr extends FuncExpr{
    result(): number {
        let base = this.exprs[0]?.result() ?? NaN
        let x = this.exprs[1]?.result() ?? NaN
        return Math.log(x)/Math.log(base) /* 换底公式 */
    }

    toLogExpr():LogExpr|undefined{
        return this
    }
}
export class MaxExpr extends FuncExpr{
    result(): number {
        let R = -Infinity
        for(let i=0;i<this.exprs.length;i++){
            let result = this.exprs[i].result()
            if(result > R) R = result
        }
        return R
    }
}
export class MinExpr extends FuncExpr{
    result(): number {
        let R = Infinity
        for(let i=0;i<this.exprs.length;i++){
            let result = this.exprs[i].result()
            if(result < R) R = result
        }
        return R
    }
}
export class IntExpr extends FuncExpr{
    result(): number {
        let r = NaN
        if(this.exprs.length > 0)
            r = this.exprs[0].result()
        if(!isNaN(r))
            r = r | 0
        return r
    }
}
export class RandomFloatExpr extends FuncExpr{
    static randomIdx = 0
    randomIdx = 0
    constructor(name:string){
        super(name)
        this.randomIdx = RandomFloatExpr.randomIdx++
    }
    result(): number {
        var ctxMap = ExprContext.ctx.rndFloatExprValues
        if(!ctxMap.has(this.randomIdx)){
            ctxMap.set(this.randomIdx, Math.random())
        }
        var rnd = ctxMap.get(this.randomIdx) ?? Math.random()
        if(this.exprs.length == 2){
            let low = this.exprs[0].result()
            let high = this.exprs[1].result()
            if(isNaN(low) || isNaN(high))
                return NaN
            if(high < low)
            {
                let tmp = low
                low = high
                high = tmp
            }
            return rnd * (high - low) + low
        }
        if(this.exprs.length == 0){
            return rnd
        }
        return NaN
    }
}
export class RandomIntExpr extends FuncExpr{
    static randomIdx = 0
    randomIdx = 0
    constructor(name:string){
        super(name)
        this.randomIdx = RandomFloatExpr.randomIdx++
    }

    result(): number {
        var ctxMap = ExprContext.ctx.rndIntExprValues
        if(!ctxMap.has(this.randomIdx)){
            ctxMap.set(this.randomIdx, Math.random())
        }
        var rnd = ctxMap.get(this.randomIdx) ?? Math.random()

        let low = 0
        let high = 0
        if(this.exprs.length == 2){
            low = this.exprs[0].result()
            high = this.exprs[1].result()
            if(isNaN(low) || isNaN(high))
                return NaN
        }
        if(this.exprs.length == 1){
            high = this.exprs[0].result()
            if(isNaN(high))
                return NaN
        }
        if(high < low){
            let tmp = high
            high = low
            low = tmp
        }
        return (rnd * (high - low) + low) | 0
    }
}