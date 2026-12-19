import { ExprFactory } from "./expr_factory";
import { condAnd, Expr, ExprContext, VarUpdateType } from "./exprs";
import { MathJaxHelper, cut_value } from "./utils";
import { VarProvider, VarProviderCluster } from "./var_provider";
export function displayDebugMessage(){
    return (window as any)["mathJaxCalcDebug"] == "1"
} 
let echart_theme: string|undefined = undefined
let echart_highlight_config:Record<string,any> = {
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
    document.body.append(edom)
}




class EchartsYData{
    value:number[] = []
}

class EchartsData{
    x_tag?:string
    data_count?:number

    x?:number[]
    y?:Map<string, EchartsYData>

    reset(x_tag:string){
        this.x_tag = x_tag
        this.x = []
        this.y = new Map()
    }
}

class Follower{
    prop?:WikiMathExpressionProperty

    follow(){}
    text(txt:string){}
    hide(){}
    show(){}
    isHide():boolean{return true}
    setHideAllCallback(f:()=>void){}
    removeHideAllBtn(){}

    hideAllBtns(){}

    hideFxBtn(){}

    echartsData:EchartsData|undefined = undefined
    needEchartsData(){return false}
    updateEcharts(){}
    needCalculateEchart(){return false}

    isUsefulFollower(){return false}
    setZIndex(idx:number){}
    getZIndex():number{return 0}

    toElementFollower():ElementFollower|undefined{
        return undefined
    }
}


class ElementFollower extends Follower{
    elem:HTMLElement
    root:HTMLElement
    txtElem:HTMLElement
    echartsElem:HTMLElement
    echartsObject:any = undefined
    echartsMarkPointCount:number = 0
    is_hide = true

    is_show_echart = false
    
    floatPosX = 0
    floatPosY = 0
    floatIndicator? :HTMLElement

    echartsData = new EchartsData()
    echartsMergeTo:ElementFollower|undefined = undefined

    hideAllCallback?:()=>void

    toElementFollower(): ElementFollower | undefined {
        return this
    }
    needEchartsData(): boolean {
        return this.is_show_echart
    }
    constructor(elem:HTMLElement){
        super()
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
    
        this.elem = elem
        this.root = document.createElement("div")
        this.root.innerHTML = `
        <span class='follower-text mathjax-follower-text'></span>
        <span class='mathjax-follower-btns'>
        <button class='btn btn-link btn-sm follower-drag-and-drop'><i class="fa fa-arrows"></i></button>
        <button class='btn btn-link btn-sm follower-echart-show'>F(x)</button>
        <button class='btn btn-link btn-sm follower-hide-all'><i class="fa fa-eye-slash"></i></button>
        <button class='btn btn-link btn-sm follower-hide'><i class="fa fa-times"></i></button>
        </span>
        <div class='echarts-elem mathjax-follower-echart'></div>`

        this.txtElem = this.root.querySelector(".follower-text")!;

        this.echartsElem = this.root.querySelector(".echarts-elem")!;
        this.echartsElem.style.display = 'none';

        (this.root.querySelector(".follower-hide") as HTMLElement).addEventListener("click",()=>{
            this.hide()
        });
        (this.root.querySelector(".follower-hide-all") as HTMLElement).addEventListener("click",()=>{
            if(this.hideAllCallback)
                this.hideAllCallback()
        });

        (this.root.querySelector(".follower-echart-show") as HTMLElement).addEventListener("click",()=>{
            if(this.echartsMergeTo != undefined){
                if(this.echartsMergeTo.isHide())
                    this.echartsMergeTo.show()
                if(!this.echartsMergeTo.is_show_echart){
                    this.echartsMergeTo.is_show_echart = true
                    calculateEcharts()// this.echartsMergeTo.updateEcharts()
                    updateFrontFollower(this.echartsMergeTo)
                }else{
                    //TODO: 已在别处显示，提示一下
                }
                return
            }
            if(this.is_show_echart){
                this.is_show_echart = false
                this.echartsElem.style.display = "none"
            }else{
                this.is_show_echart = true
                calculateEcharts()//this.updateEcharts()    
                updateFrontFollower(this)
            }
            this.follow()
        });

        {
            //setup drag and drop
            let dropBtn = this.root.querySelector(".follower-drag-and-drop") as HTMLElement
            let mousemoving = false
            let initDeltaX:number,initDeltaY:number
            dropBtn.addEventListener("mousedown",(e:MouseEvent)=>{
                mousemoving = true
                initDeltaX = this.floatPosX - e.pageX
                initDeltaY = this.floatPosY - e.pageY
                e.preventDefault()
            })
            document.body.addEventListener("mousemove",(e:MouseEvent)=>{
                if(mousemoving){
                    this.floatPosX = initDeltaX + e.pageX
                    this.floatPosY = initDeltaY + e.pageY
                    this.follow()
                    e.preventDefault()
                }
            })
            document.body.addEventListener("mouseup",(e)=>{
                if(mousemoving){
                    mousemoving = false
                    e.preventDefault()
                }
            })
            // dropBtn.addEventListener("mouseleave",()=>{
            //     mousemoving = false
            // })

            let touch_identifier:number|undefined
            let init_point_x:number,init_point_y:number

            dropBtn.addEventListener("touchstart",(ev:TouchEvent)=>{
                if(touch_identifier) return;
                if(ev.targetTouches.length == 0) return;
                touch_identifier = ev.targetTouches[0].identifier;
                init_point_x = this.floatPosX - ev.targetTouches[0].pageX;
                init_point_y = this.floatPosY - ev.targetTouches[0].pageY;
                ev.preventDefault()
            })
            dropBtn.addEventListener("touchmove",(ev)=>{
                for(var i=0;i<ev.changedTouches.length;i++){
                    if(ev.changedTouches[i].identifier == touch_identifier){
                        this.floatPosX = init_point_x + ev.changedTouches[i].pageX
                        this.floatPosY = init_point_y + ev.changedTouches[i].pageY
                        this.follow()
                        ev.preventDefault()
                    }
                }
            })
            dropBtn.addEventListener("touchend",(ev)=>{
                for(var i=0;i<ev.changedTouches.length;i++){
                    if(ev.changedTouches[i].identifier == touch_identifier){
                        touch_identifier = undefined;
                        ev.preventDefault()
                    }
                }    
            })
        }
        
        this.root.style.display = "none"

        this.root.classList.add("mathjax-follower-bg")
        this.root.style.zIndex = "5"
        // document.body.append(this.root)

        if(this.elem){
            let floatContainer = document.createElement("div")
            floatContainer.style.display = 'inline-block'
            floatContainer.style.position = 'relative'
            floatContainer.style.width = "0"
            floatContainer.style.height = "0"
            floatContainer.style.verticalAlign = 'top'
            
            this.floatIndicator = document.createElement("hr")
            this.floatIndicator!.style.width = "0"
            this.floatIndicator!.style.position = "absolute" 
            this.floatIndicator!.style.display = "none"
            this.floatIndicator!.classList.add("follower-hr-line")

            floatContainer.appendChild(this.floatIndicator)
            floatContainer.appendChild(this.root)
            if(this.elem.children.length > 0){
                this.elem.insertBefore(floatContainer, this.elem.firstChild)
            }else{
                this.elem.appendChild(floatContainer)
            }
        }

        this.follow()


        this.root.addEventListener("click",()=>{
            updateFrontFollower(this)
        })
    }

    hideAllBtns(){
        let elems = this.root.getElementsByTagName("button")
        for(let i=0;i<elems.length;i++){
            //留一个关闭悬浮框的按钮别删
            if(elems[i].classList.contains("follower-hide-all"))
                continue
            elems[i].style.display = 'none'
        }
    }

    hideFxBtn(): void {
        let elem = this.root.getElementsByClassName("follower-echart-show")
        for(let i=0;i<elem.length;i++){
            let e = elem[i] as HTMLElement
            e.style.display = 'none'
        }
    }

    isUsefulFollower(): boolean {
        return true
    }

    setZIndex(idx: number): void {
        this.root.style.zIndex = idx + ""
    }
    getZIndex(): number {
        return +(this.root.style.zIndex)
    }
    removeHideAllBtn(){
        let btn = this.root.querySelector(".follower-hide-all")
        if(btn){
            btn.remove()
        }
    }
    follow_offset = undefined
    follow(){
        let rect = this.elem.getBoundingClientRect()
        let mrect = this.root.getBoundingClientRect()
        
        let X = (rect.width - mrect.width)/2
        let Y = (rect.height - mrect.height)/2
        if(X < 0)
            X = 0
        if(Y < 0)
            Y = 0
        X += this.floatPosX
        Y += this.floatPosY

        this.root.style.left =X + "px"
        this.root.style.top = Y + "px"

        let dX = X - rect.width/2
        let dY = Y - rect.height/2

        //to the center instead of LU
        dX += mrect.width/2

        this.floatIndicator!.style.left = rect.width/2 + "px"
        this.floatIndicator!.style.top = rect.height/2 + "px"
        let length = Math.sqrt(dX * dX + dY * dY)
        this.floatIndicator!.style.width = length + "px"
        let angle = Math.atan2(dY, dX)
        let transform = 
            "translate(" + (-length/2) + "px,0px) rotate(" + angle + "rad) translate(" + (length/2) + "px,0px)"

        this.floatIndicator!.style.transform = transform
    }
    text(txt:string){
        this.txtElem.innerText = txt
        MathJaxHelper.updateMathJax([this.txtElem])
    }

    hide(){
        this.is_hide = true
        this.is_show_echart = false
        this.echartsElem.style.display = 'none'
        this.root.style.display = "none"
        this.echartsElem.style.display = "none"
        this.floatIndicator!.style.display = "none"
    }
    show(){
        this.is_hide = false
        this.root.style.display="block"
        this.floatIndicator!.style.display="block"
    }
    isHide(): boolean {
        return this.is_hide
    }
    setHideAllCallback(f: () => void): void {
        this.hideAllCallback = f
    }

    needCalculateEchart(): boolean {
        return this.is_show_echart
    }
    updateEcharts(): void {
        if(!this.is_show_echart)
            return
        this.echartsElem.style.display = "block"
        let fixed = (x:number)=>{
            let r = cut_value(x, false, true)
            return r
            // let r:string = x.toFixed(4)
            // let tail = r.length
            // if(re.exec(r)){
            //     while(tail > 1 && r[tail-1] == '0')
            //         tail--
            //     if(tail > 1 && r[tail-1] == '.')
            //         tail--    
            // }
            // return r.substring(0,tail)
        }
        let fixedY = (x:number)=>{
            let show_percent = this.prop && this.prop.show_percent
            return cut_value(x, !!show_percent, true, false)
            // let r:string = x.toFixed(4)
            // if(show_percent){
            //     r = (x * 100).toFixed(2)
            // }
            // let tail = r.length
            // if(re.exec(r)){
            //     while(tail > 1 && r[tail-1] == '0')
            //         tail--
            //     if(tail > 1 && r[tail-1] == '.')
            //         tail--
            // }
            // return r.substring(0,tail) + (show_percent ? "%" : "")
        }
        function cleanup_mathjax(n:string):string{
            let m = new RegExp("^(.*)_\\{?(.*?)\\}?$").exec(n)
            if(m){
                return m[1].replace("^","") + m[2]
            }else{
                return n.replace("^","")
            }
        }
        function escapeHtml(x:string):string{
            return (window as any)['echarts'].format.encodeHTML(x)
        }
        function name_to_html(n:string):string{
            let m = new RegExp("^(.*)_\\{?(.*?)\\}?$").exec(n)
            if(m){
                return escapeHtml(m[1].replace("^","")) + "<sub>" + escapeHtml(m[2]) + "</sub>"
            }else{
                return escapeHtml(n.replace("^",""))
            }
        }

        let mark_point_count = 0
        /* echarts选项样式 */
        let option :any = {
            xAxis:{
                name:cleanup_mathjax(this.echartsData.x_tag!).replace(new RegExp("[<>]"),""), /* 无需过滤，意思一下 */
                axisLine:{
                    onZero: false
                }
            },
            yAxis:{
                axisLabel:{
                    formatter:(v:any)=>{
                        return fixedY(v)
                    }
                },
                axisLine:{
                    onZero: false
                }
            },
            title:{show:false},
            legend:{show:false},
            grid: {
                left:  echart_highlight_config.grid_left,
                right: echart_highlight_config.grid_right,
                top: echart_highlight_config.grid_top,
                bottom: echart_highlight_config.grid_bottom,
              },
            tooltip:{
                trigger:'axis',
                axisPointer: {
                    type: 'line',
                    lineStyle:{
                        color:echart_highlight_config.tooltip_axis_pointer_linestyle_color
                    }
                },
          
                formatter:(p:any)=>{
                    let ret = ""
                    for(let i=0;i<p.length;i++){
                        if(i==0){
                            ret = "当" + name_to_html(this.echartsData.x_tag!) + "=" + fixed(p[i].data[0]) + "时<br>"
                        }else{
                            ret += "<br>"
                        }
                        ret += name_to_html(p[i].seriesName) + "=" + fixedY(p[i].data[1])
                    }
                    return ret
                },
                valueFormatter:function(v:number){
                    return fixedY(v)
                }
            },
            series:[]
        }

        let graph_type = VarProvider.lastTouchedVarProvider?.getEchartType() ?? 'line'

        this.echartsData.y!.forEach((v,k)=>{
            if(this.echartsData.y!.size > 1 && k == "ans")
                return

            let yname = cleanup_mathjax(k).replace(new RegExp("[<>]"),"")

            let only_has_one_yaxis = false
            if(this.echartsData.y!.size == 1 || 
                (this.echartsData.y!.size == 2 && this.echartsData.y!.has("ans"))){
                option.yAxis['name'] = yname
                only_has_one_yaxis = true
            }
    
            let values = []
            for(let i=0;i<this.echartsData.x!.length;i++){
                if(v.value[i] != undefined){
                    values.push([this.echartsData.x![i], v.value[i]])
                }
            }
            option.series.push({
                type:graph_type,
                name:yname,
                data:values,
                symbol:'none',
            })

            for(let i=0;i<100;i++){
                if(this.echartsData.x![-1-i] == undefined)
                    break;
                mark_point_count++

                let item_style = ()=>{
                    if(graph_type == 'bar'){
                        return  {
                            borderWidth: echart_highlight_config.data_itemstyle_bar_border_width,
                            borderColor: echart_highlight_config.data_itemstyle_bar_border_color,
                            color:echart_highlight_config.data_itemstyle_bar_color
                        }
                    }
                        
                    return {
                        borderWidth: echart_highlight_config.data_itemstyle_line_border_width,
                        borderColor: echart_highlight_config.data_itemstyle_line_border_color,
                        color: i == 0 ? echart_highlight_config.data_itemstyle_line_color_0 : echart_highlight_config.data_itemstyle_line_color_i
                    }
                }

                option.series.push({
                    type:graph_type,
                    name:yname,
                    tooltip:{show:false},
                    barGap: "-100%",
                    label: {
                        "show": true, 
                        color:echart_highlight_config.label_color,
                        textBorderColor: echart_highlight_config.text_border_color,
                        textBorderWidth:echart_highlight_config.text_border_width,
                        formatter: (only_has_one_yaxis ?
                            (params:any) => {
                                return "(" + fixed(params.data[0]) + ", " + fixedY(params.data[1]) + ")"
                            }:
                            (params:any) => {
                                return cleanup_mathjax(params.seriesName).replace(new RegExp("[{}]"), "")
                                + " (" + fixed(params.data[0]) + ", " + fixedY(params.data[1]) + ")"
                            }
                        )
                   },
                   data:[[this.echartsData.x![-1-i], v.value[-1-i]]],
                    symbol: 'circle',
                    symbolSize: echart_highlight_config.data_symbol_size,
                    itemStyle: item_style()
                })
            }
            
        })
        // console.log(option)

        let canMerge = this.echartsMarkPointCount <= mark_point_count
        this.echartsMarkPointCount = mark_point_count
        
        if(this.echartsObject == undefined){
            if(echart_theme){
                this.echartsObject = (window as any)["echarts"].init(this.echartsElem, echart_theme)
            }else{
                this.echartsObject = (window as any)["echarts"].init(this.echartsElem)
            }
        }
        this.echartsObject.setOption(option, !canMerge)
    }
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
let factory = new ExprFactory()

let exprs:Array<Expr> = []
let followers :Array<Follower> = []

let front_zIndex = 300
function updateFrontFollower(follower:Follower){
    if(follower.getZIndex() == front_zIndex)
        return
    // for(let i=0;i<followers.length;i++){
    //     followers[i].setZIndex(front_zIndex)
    // }
    follower.setZIndex(++front_zIndex)
}

function isAllFollowersHide(){
    for(var i=0;i<followers.length;i++)
        if(!followers[i].isHide())
            return false
    return true
}

class WikiMathExpressionProperty{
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
let props:Array<WikiMathExpressionProperty> = []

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
        exprs.push(e)
        let follower : Follower
        if(prop.show_result){
            follower = new ElementFollower(maths[m] as HTMLElement)
        }else{
            follower = new Follower()
        }
        followers.push(follower)
        props.push(prop)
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
console.log("公式计算器共成功解析" + exprs.length + "个公式")

{
    //处理prop.name和prop.to，把图像从一个地方合并到另一个地方
    let followerNameMap = new Map<string, ElementFollower>()
    for(let i=0;i<followers.length;i++){
        if(props[i].name!=undefined){
            let follower = followers[i].toElementFollower()
            if(follower){
                followerNameMap.set(props[i].name!, follower)
            }
        }
    }
    for(let i=0;i<followers.length;i++){
        if(props[i].to != undefined && followerNameMap.has(props[i].to!)){
            let follower = followers[i].toElementFollower()
            if(follower){
                follower.echartsMergeTo = followerNameMap.get(props[i].to!)
            }
        }
    }
}

function calculate(){
    if(exprs.length == 0){
        console.log("公式列表为空，无可计算公式")
        return
    }
    let need_display_followers = isAllFollowersHide()

    ExprContext.ctx.reset()
    for(let i=0;i<followers.length;i++){
        let follower = followers[i]
        if(follower)
            follower.text("未知")
    }

    for(let i=0;i<varproviders.length;i++){
        varproviders[i].updateContext()
    }
    let expr_ttl = []
    for(let i=0;i<exprs.length;i++){
        if(props[i].ttl == undefined){
            expr_ttl[i] = 1
        }else{
            expr_ttl[i] = props[i].ttl
        }
    }
    for(let i=0;i<100;i++){
        let someexpr_changed = false
        for(let m=0;m<exprs.length;m++){
            ExprContext.ctx.changed = false
            if(expr_ttl[m]! <= 0)
                continue
            let needLatexPrefix = props[m].needLatexVariablePrefix()

            if(props[m].type == "logic"){
                let logic = exprs[m].toLogicExprLike()
                if(logic){
                    if(displayDebugMessage())
                        console.log("公式" + exprs[m].toString() +"进行逻辑断言")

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
                        if(!props[i].displayEmojiIfPossible()){
                            updated_vars += "矛盾"
                        }
                    }
                    if(updated_vars.length > 0){
                        expr_ttl[m]!--
                    }

                    let _follower = followers[m]
                    if(_follower){
                        if(_follower.isHide() && need_display_followers)
                            _follower.show()
                        if(!_follower.isHide()){
                            if(updated_vars.length > 0)
                                _follower.text(updated_vars)
                            _follower.follow()
                        }
                    }
                    
                    if(ExprContext.ctx.changed){
                        someexpr_changed = true
                    }
                    continue
                }else{
                    if(displayDebugMessage())
                        console.log("公式" + exprs[m].toString() +"不会被视为逻辑断言，因为它不能被转换为一个逻辑类型的表达式")
                }
            }

            if(exprs[m].hasResult()){
                let updated_vars = ""
                ExprContext.ctx.changedCallback = (name,value,changed)=>{

                    if(updated_vars.length > 0) updated_vars += "\n"
                    updated_vars += "\\(" + name + "=" + cut_value(value, !!props[m].show_percent, true, true) + "\\)"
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

                let result = exprs[m].result()

                if(compare_result != undefined){
                    if(updated_vars.length > 0) updated_vars += "\n"
                    if(compare_result){
                        updated_vars += "✔️"
                        if(!props[m].displayEmojiIfPossible())
                            updated_vars += "成立"
                    }else{
                        updated_vars += "❌"
                        if(!props[m].displayEmojiIfPossible())
                            updated_vars += "不成立"
                    }
                }
                // show ans
                if(updated_vars.length == 0){
                    if(needLatexPrefix){
                        updated_vars = "\\(ans=" + cut_value(result, !!props[m].show_percent, true, true) + "\\)"
                    }else{
                        updated_vars = cut_value(result, !!props[m].show_percent, true, false)
                    }
                }
                if(displayDebugMessage())
                console.log("公式求值：" + exprs[m].toString() + "-> " + result)
                let _follower = followers[m]
                if(_follower){
                    if(_follower.isHide() && need_display_followers)
                        _follower.show()
                    if(!_follower.isHide()){
                        _follower.text(updated_vars)
                        _follower.follow()
                    }
                }

                if(ExprContext.ctx.changed){
                    someexpr_changed = true
                    expr_ttl[m]!--
                }
                continue
            }

            {
                let _follower = followers[m]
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
}

export function calculateEcharts(){
    if(VarProvider.lastTouchedVarProvider == undefined)
        return;

    {
        let need_calculate_echart = false
        for(let i=0;i<followers.length;i++){
            if(followers[i].needCalculateEchart()){
                need_calculate_echart = true
                break
            }
        }
        if(!need_calculate_echart)
            return;
    }

    for(let i=0;i<followers.length;i++){
        let e = followers[i].echartsData
        if(e)
            e.reset(VarProvider.lastTouchedVarProvider.varname)
    }

    let idx = 0

    let recordValue = (v:number, idx:number)=>{
        //calculate every things
        ExprContext.ctx.reset()
        for(let i=0;i<varproviders.length;i++){
            varproviders[i].updateContext()
        }
        ExprContext.ctx.set(VarProvider.lastTouchedVarProvider!.varname, v)

        let expr_ttl = []
        for(let i=0;i<props.length;i++){
            if(props[i].ttl != undefined){
                expr_ttl[i] = props[i].ttl
            }else{
                expr_ttl[i] = 1
            }
        }
        for(let i=0;i<100;i++){
            let someexpr_changed = false
            for(let m=0;m<exprs.length;m++){
                if(expr_ttl[m]!<=0)
                    continue
                ExprContext.ctx.changed = false

                let handled = false
                if(props[m].type == "logic"){
                    let logic = exprs[m].toLogicExprLike()
                    logic!.assert_result(true, {
                        anything_changed: function (varname: string, result: boolean) {
                        },
                        assert_failed: function () {
                        }
                    })
                    if(ExprContext.ctx.changed){
                        someexpr_changed = true
                        expr_ttl[m]!--
                    }
                    handled = true
                }

                if(!handled && exprs[m].hasResult()){
                    let echartData = followers[m].echartsData
                    let save_additional_data = true
                    {
                        //如果当前的follower将数据送给了别人，就更新别人的echartData，不要更新自己的echartData
                        let elemFollower = followers[m].toElementFollower()
                        if(elemFollower && elemFollower.echartsMergeTo){
                            echartData = elemFollower.echartsMergeTo.echartsData
                            save_additional_data = false
                            if(!elemFollower.echartsMergeTo.needEchartsData())
                                echartData = undefined
                        }else{
                            //如果自己的echart没有显示，那就没有必要记录数据
                            if(!followers[m].needEchartsData())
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
                    let ans = exprs[m].result()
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
                        expr_ttl[m]!--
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

    for(let i=0;i<followers.length;i++){
        let e = followers[i].echartsData
        if(e){
            e.data_count = idx
        }
        followers[i].updateEcharts()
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

for(let i=0;i<followers.length;i++){
    followers[i].setHideAllCallback(function(){
        for(let i=0;i<followers.length;i++){
            followers[i].hide()
        }
    })
}

{
    let usefulFollowerCount = 0
    for(let i=0;i<followers.length;i++){
        if(followers[i].isUsefulFollower())
            usefulFollowerCount++
    }
    if(usefulFollowerCount == 1){
        for(let i=0;i<followers.length;i++){
            followers[i].removeHideAllBtn()
        }
    }
}
if(followers.length > 0){
    window.addEventListener("resize", function(){
        for(let i=0;i<followers.length;i++){
            followers[i].follow()
        }
    })    
}

if(varproviders.length == 1){
    varproviders[0].hideLockBtn()
}

// calculate()