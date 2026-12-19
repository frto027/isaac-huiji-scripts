import { ExprFactory } from "./expr_factory";
import { condAnd, Expr, ExprContext, VarUpdateType } from "./exprs";
import { EchartsYData, ElementFollower, Follower } from "./follower";
import { inpage_graphs, parse_inpage_echart } from "./inpage_echart";
import { MathJaxHelper, cut_value } from "./utils";
import { VarProvider, VarProviderCluster } from "./var_provider";
export function displayDebugMessage(){
    return (window as any)["mathJaxCalcDebug"] == "1"
} 
export let echart_theme: string|undefined = undefined
export let echart_highlight_config:Record<string,any> = {
    //这个对象的key会被遍历，并添加由wikitext输入的内容，注意过滤
    label_color:'black',
    text_border_color:'white',
    text_border_width:2,
    
    tooltip_axis_pointer_linestyle_color:'black',
    
    data_symbol_size:5,
    data_itemstyle_bar_border_width:2,
    data_itemstyle_bar_border_color:'black',
    data_itemstyle_bar_color:'black',
    
    data_itemstyle_line_border_width:2,
    data_itemstyle_line_border_color:'#EE6666',
    data_itemstyle_line_color_0:'green',
    data_itemstyle_line_color_i:'white',
    
    grid_left: 50,
    grid_right: 60,
    grid_top: 40,
    grid_bottom: 30,
}
{
    let edom = document.createElement("script")
    edom.src = 'https://spa.huijistatic.com/www/echarts/5.4.0/echarts.min.js'
    edom.onload = function(){
        let theme_div = document.getElementById("mathjax_echart_theme")
        if(theme_div == undefined)
            return

        //自定义echart_highlight_config属性
        for(let k in echart_highlight_config){
            let v = theme_div.getAttribute("data-" + k)
            if(v){
                if(typeof(echart_highlight_config[k]) == "number"){
                    echart_highlight_config[k] = +v
                }else if(typeof(echart_highlight_config[k]) == "string"){
                    echart_highlight_config[k] = v
                }
            }
        }
        
        try{
            let theme_json = JSON.parse(theme_div.innerText)
            echart_theme = 'mathjax_echart_theme';
            (window as any)["echarts"].registerTheme(echart_theme, theme_json)
            console.log("公式计算器已加载echart主题", theme_json, echart_highlight_config)
        }catch(e){
            console.error(e)
            return
        }
    }
    edom.addEventListener("load", ()=>{
        if(inpage_graphs.length > 0)
            calculate(false)
    })
    document.body.append(edom)
}


let varproviders:Array<VarProvider> = []
let varproviders_elems = document.getElementsByClassName("mathvar-hint")
for(let i=0;i<varproviders_elems.length;i++){
    try{
        varproviders.push(new VarProvider(varproviders_elems[i], calculate))
    }catch(e){
        console.error(e)
    }
}
if(varproviders.length > 0)
    varproviders[0].showHelp()

for(let i=0;i<varproviders.length;i++){
    VarProviderCluster.instance.register(varproviders[i])
}

let maths = document.getElementsByTagName("math")
export let factory = new ExprFactory()

interface CalculatedHtmlMath{
    expr:Expr
    follower:Follower
    prop:WikiMathExpressionProperty

    // for calculate temp
    expr_ttl:number
};

export let mathExprs:CalculatedHtmlMath[] = []


export class WikiMathExpressionProperty{
    show_result?:boolean
    show_percent?:boolean
    ttl:number|undefined = undefined
    name:string|undefined = undefined
    to:string|undefined = undefined
    is_katex = false
    type:string = "math" //math / logic

    ui?:string = undefined

    
    displayEmojiIfPossible(){
        if(this.ui == "tiny" || this.ui == "btntiny")
            return true
        return false
    }
    needLatexVariablePrefix(){
        if(this.ui == "tiny" || this.ui == "btntiny")
            return false
        return true
    }
    needBtn(){
        if(this.ui == "tiny"){
            return false
        }
        if(this.ui == "nobtn"){
            return false
        }
        return true
    }

    needFxBtn(){
        if(this.type == "logic")
            return false
        return true
    }
}

function need_calc_math(elem:Element, prop:WikiMathExpressionProperty){
    while(elem.tagName == "math" || elem.tagName.indexOf("mjx-")>=0  || elem.tagName.indexOf("MJX-")>=0){
        if(elem.parentElement){
            elem = elem.parentElement
        }else{
            break
        }
    }

    let is_katex = false
    while(elem && elem.classList.contains("katex-mathml") || elem.classList.contains("katex")){
        elem = elem.parentElement!
        is_katex = true
    }
    if(is_katex && elem && !elem.hasAttribute("data-calc"))
        elem = elem.parentElement!

    if(elem?.hasAttribute("data-calc") ?? false){
        if(elem.getAttribute("data-calc") == "1"){
            prop.is_katex = is_katex
            prop.show_result = (elem.getAttribute("data-showresult") || "1") == "1"
            prop.show_percent = (elem.getAttribute("data-percent") || "0") == "1"
            prop.ui = elem.getAttribute("data-ui") || ""
            prop.name = elem.getAttribute("data-name") || undefined
            prop.to = elem.getAttribute("data-to") || undefined
            prop.ttl = +(elem.getAttribute("data-ttl") || "1")
            prop.type = elem.getAttribute("data-type") || "math"
            if(!isFinite(prop.ttl))
                prop.ttl = 1
            return true
        }
    }
    return false
}

for(let m=0;m<maths.length;m++){
    let prop = new WikiMathExpressionProperty()
    if(!need_calc_math(maths[m], prop))
        continue
    try{
        let mathMLElem:Element = maths[m]
        if(prop.is_katex && mathMLElem.children.length == 1 && mathMLElem.children[0].tagName == 'semantics'){
            let sem = mathMLElem.children[0]
            if(sem.children.length == 2 && sem.children[1].tagName == 'annotation')
                mathMLElem = sem.children[0]
        }
        let e = factory.fromMathML(mathMLElem)
        let follower : Follower
        if(prop.show_result){
            follower = new ElementFollower(maths[m] as HTMLElement)
        }else{
            follower = new Follower()
        }
        mathExprs.push({
            expr: e,
            follower: follower,
            prop: prop,

            expr_ttl: 0
        })

        follower.prop = prop

        //fix expr
        if(prop.ttl != undefined && prop.ttl > 1){
            function fixCanBeCompare(e:Expr){
                let assign = e.toAssignExpr()
                if(assign){
                    assign.canBeCmp = false
                }
                let select = e.toSelectExpr()
                if(select){
                    for(let i=0;i<select.items.length;i++){
                        //don't fix the condition
                        fixCanBeCompare(select.items[i].value)
                    }
                }else{
                    e.visit(fixCanBeCompare)
                }
            }
            fixCanBeCompare(e)
        }
        if(prop.type == "logic"){
            function fixLogic(e:Expr){
                let assign = e.toAssignExpr()
                if(assign){
                    assign.onlyLogicAssign = true
                }
                let select = e.toSelectExpr()
                if(select){
                    // for(let i=0;i<select.items.length;i++){
                    //     //don't fix the condition
                    //     fixLogic(select.items[i].value)
                    // }
                }else{
                    e.visit(fixLogic)
                }
            }
            fixLogic(e)
        }
        if(!prop.needBtn())
            follower.hideAllBtns()
        if(!prop.needFxBtn())
            follower.hideFxBtn()

        console.log("已解析公式：", e.toString(), e)
    }catch(e){
        console.log("以下公式没有被解析，因为",e,maths[m])
    }
}
console.log("公式计算器共成功解析" + mathExprs.length + "个公式")

{
    //处理prop.name和prop.to，把图像从一个地方合并到另一个地方
    let followerNameMap = new Map<string, ElementFollower>()
    for(const e of mathExprs){
        if(e.prop.name != undefined){
            let follower = e.follower.toElementFollower()
            if(follower){
                followerNameMap.set(e.prop.name, follower)
            }
        }
    }
    
    for(const e of mathExprs){
        if(e.prop.to != undefined && followerNameMap.has(e.prop.to)){
            let follower = e.follower.toElementFollower()
            if(follower)
                follower.echartsMergeTo = followerNameMap.get(e.prop.to)
        }
    }
}

function calculate(allowFollowerPopup = true){
    if(mathExprs.length == 0 && inpage_graphs.length == 0){
        console.log("公式列表为空，无可计算公式")
        return
    }

    const need_display_followers = allowFollowerPopup && mathExprs.every(e=>e.follower.isHide())

    ExprContext.ctx.reset()
    for(const e of mathExprs)
        e.follower.text("未知")

    for(const vp of varproviders)
        vp.updateContext()

    ExprContext.ctx.changed = false
    for(const e of mathExprs){
        if(e.prop.ttl == undefined){
            e.expr_ttl = 1
        }else{
            e.expr_ttl = e.prop.ttl
        }
    }

    for(let i=0;i<100;i++){
        let someexpr_changed = false
        for(let e of mathExprs){
            ExprContext.ctx.changed = false
            if(e.expr_ttl <= 0)
                continue
            let needLatexPrefix = e.prop.needLatexVariablePrefix()

            if(e.prop.type == "logic"){
                let logic = e.expr.toLogicExprLike()
                if(logic){
                    if(displayDebugMessage())
                        console.log("公式" + e.expr.toString() +"进行逻辑断言")

                    let updated_vars = ""
                    let hasAssertFailed = false
                    // let changed_count = 0
                    logic.assert_result(true, {
                        anything_changed: function (varname: string, result: boolean) {
                            // changed_count++
                            if(updated_vars.length > 0) updated_vars += "，"
                            updated_vars += "\\(" +varname + "\\leftarrow " + (result ? "真" : "假") + "\\)"
                        },
                        assert_failed: function () {
                            hasAssertFailed = true
                        }
                    })
                    // if(changed_count > 1)
                    //     updated_vars += "\n"

                    if(hasAssertFailed){
                        if(updated_vars.length > 0)
                            updated_vars += "，"
                        updated_vars += "❌"
                        if(!e.prop.displayEmojiIfPossible()){
                            updated_vars += "矛盾"
                        }
                    }
                    if(updated_vars.length > 0){
                        e.expr_ttl--
                    }

                    if(e.follower){
                        if(e.follower.isHide() && need_display_followers)
                            e.follower.show()
                        if(!e.follower.isHide()){
                            if(updated_vars.length > 0)
                                e.follower.text(updated_vars)
                            e.follower.follow()
                        }
                    }
                    
                    if(ExprContext.ctx.changed){
                        someexpr_changed = true
                    }
                    continue
                }else{
                    if(displayDebugMessage())
                        console.log("公式" + e.expr.toString() +"不会被视为逻辑断言，因为它不能被转换为一个逻辑类型的表达式")
                }
            }

            if(e.expr.hasResult()){
                let updated_vars = ""
                ExprContext.ctx.changedCallback = (name,value,changed)=>{

                    if(updated_vars.length > 0) updated_vars += "\n"
                    updated_vars += "\\(" + name + "=" + cut_value(value, !!e.prop.show_percent, true, true) + "\\)"
                }

                let compare_result : boolean | undefined = undefined
                ExprContext.ctx.compareResultCallback = (expr,result)=>{
                    compare_result = condAnd(compare_result, result)
                    // if(expr.cmpResult != undefined){
                    //     if(compare_result == undefined || compare_result){
                    //         compare_result = expr.cmpResult
                    //     }
                    // }
                }

                let result = e.expr.result()

                if(compare_result != undefined){
                    if(updated_vars.length > 0) updated_vars += "\n"
                    if(compare_result){
                        updated_vars += "✔️"
                        if(!e.prop.displayEmojiIfPossible())
                            updated_vars += "成立"
                    }else{
                        updated_vars += "❌"
                        if(!e.prop.displayEmojiIfPossible())
                            updated_vars += "不成立"
                    }
                }
                // show ans
                if(updated_vars.length == 0){
                    if(needLatexPrefix){
                        updated_vars = "\\(ans=" + cut_value(result, !!e.prop.show_percent, true, true) + "\\)"
                    }else{
                        updated_vars = cut_value(result, !!e.prop.show_percent, true, false)
                    }
                }
                if(displayDebugMessage())
                console.log("公式求值：" + e.expr.toString() + "-> " + result)
                if(e.follower){
                    if(e.follower.isHide() && need_display_followers)
                        e.follower.show()
                    if(!e.follower.isHide()){
                        e.follower.text(updated_vars)
                        e.follower.follow()
                    }
                }

                if(ExprContext.ctx.changed){
                    someexpr_changed = true
                    e.expr_ttl--
                }
                continue
            }

            {
                let _follower = e.follower
                if(_follower){
                    if(_follower.isHide() && need_display_followers)
                        _follower.show()
                }
            }
        }
        if(!someexpr_changed){
            if(displayDebugMessage())
                console.log("没有值被更新，迭代终止")
            break
        }
    }
    if(ExprContext.ctx.changed){
        console.error("公式结果未收敛")
    }
    if(inpage_graphs.length > 0){
        ExprContext.ctx.changedCallback = undefined
        ExprContext.ctx.compareResultCallback = undefined
        for(const graph of inpage_graphs)
            graph.calculate()
    }
}

export function calculateEcharts(){
    if(VarProvider.lastTouchedVarProvider == undefined)
        return;

    if(!mathExprs.find(e=>e.follower.needCalculateEchart()))
        return

    for(const e of mathExprs)
        e.follower.echartsData?.reset(VarProvider.lastTouchedVarProvider.varname)

    let idx = 0

    let recordValue = (v:number, idx:number)=>{
        //calculate every things
        ExprContext.ctx.reset()
        for(let i=0;i<varproviders.length;i++){
            varproviders[i].updateContext()
        }
        ExprContext.ctx.set(VarProvider.lastTouchedVarProvider!.varname, v)

        for(const e of mathExprs){
            if(e.prop.ttl != undefined){
                e.expr_ttl = e.prop.ttl
            }else{
                e.expr_ttl = 1
            }
        }
        for(let i=0;i<100;i++){
            let someexpr_changed = false
            for(const e of mathExprs){
                if(e.expr_ttl<=0)
                    continue
                ExprContext.ctx.changed = false

                let handled = false
                if(e.prop.type == "logic"){
                    let logic = e.expr.toLogicExprLike()
                    logic!.assert_result(true, {
                        anything_changed: function (varname: string, result: boolean) {
                        },
                        assert_failed: function () {
                        }
                    })
                    if(ExprContext.ctx.changed){
                        someexpr_changed = true
                        e.expr_ttl--
                    }
                    handled = true
                }

                if(!handled && e.expr.hasResult()){
                    let echartData = e.follower.echartsData
                    let save_additional_data = true
                    {
                        //如果当前的follower将数据送给了别人，就更新别人的echartData，不要更新自己的echartData
                        let elemFollower = e.follower.toElementFollower()
                        if(elemFollower && elemFollower.echartsMergeTo){
                            echartData = elemFollower.echartsMergeTo.echartsData
                            save_additional_data = false
                            if(!elemFollower.echartsMergeTo.needEchartsData())
                                echartData = undefined
                        }else{
                            //如果自己的echart没有显示，那就没有必要记录数据
                            if(!e.follower.needEchartsData())
                                echartData = undefined
                        }
                    }
                    if(echartData){
                        echartData.x![idx] = v
                    }

                    let setY = (name:string, value:number)=>{
                        if(echartData == undefined)
                            return
                        if(!echartData.y!.has(name))
                            echartData.y!.set(name, new EchartsYData())
                        echartData.y!.get(name)!.value[idx] = value
                    }
                    ExprContext.ctx.changedCallback = (name,value,changed)=>{
                        if(changed != VarUpdateType.NOT_CHANGED)
                        setY(name,value)
                    }
    
                    let compare_result : boolean | undefined = undefined
                    ExprContext.ctx.compareResultCallback = (expr,result)=>{
                        compare_result = condAnd(compare_result, result)
                        // if(expr.cmpResult != undefined){
                        //     if(compare_result == undefined || compare_result){
                        //         compare_result = expr.cmpResult
                        //     }
                        // }
                    }
                    let ans = e.expr.result()
                    if(save_additional_data){
                        if(compare_result != undefined){
                            setY("cmp", compare_result ? 1 : 0)
                        }
                        setY("ans", ans)    
                    }

                    ExprContext.ctx.changedCallback = ()=>{}
                    ExprContext.ctx.compareResultCallback = ()=>{}

                    if(ExprContext.ctx.changed){
                        someexpr_changed = true
                        e.expr_ttl--
                    }
                }
            }
            if(!someexpr_changed){
                break
            }
        }


    }

    VarProvider.lastTouchedVarProvider.forEachValues((v)=>{
        recordValue(v, idx++)
    })

    //we need highlight the last variable in echarts
    recordValue(VarProvider.lastTouchedVarProvider.getAlighedValue(), -1)
    for(let i=0;i<VarProvider.lastTouchedVarProvider.highlightValues.length;i++){
        recordValue(VarProvider.lastTouchedVarProvider.highlightValues[i], -2 - i)
    }

    for(const e of mathExprs){
        if(e.follower.echartsData){
            e.follower.echartsData.data_count = idx
        }
        e.follower.updateEcharts()
    }
}

VarProvider.globalDrawStartCallback = function(){
    VarProvider.globalDrawStartCallback = undefined
    for(let i=0;i<varproviders.length;i++){
        if(!varproviders[i].drawStarted)
            varproviders[i].start_draw()
    }
    calculate()
}

for(const e of mathExprs){
    e.follower.setHideAllCallback(function(){
        for(const e of mathExprs){
            e.follower.hide()
        }
    })
}

if(mathExprs.filter(e=>e.follower.isUsefulFollower()).length == 1){
    for(const e of mathExprs)
        e.follower.removeHideAllBtn()
}


if(mathExprs.length > 0){
    window.addEventListener("resize", function(){
        for(const e of mathExprs)
            e.follower.follow()
    })    
}

if(varproviders.length == 1){
    varproviders[0].hideLockBtn()
}

parse_inpage_echart()
if(inpage_graphs.length > 0)
    calculate(false)
