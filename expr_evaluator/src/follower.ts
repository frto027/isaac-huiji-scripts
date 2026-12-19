import { WikiMathExpressionProperty, calculateEcharts, echart_highlight_config, echart_theme } from "./eval";
import { MathJaxHelper, cut_value } from "./utils";
import { VarProvider } from "./var_provider";

export class EchartsYData{
    value:number[] = []
}

let front_zIndex = 300
function updateFrontFollower(follower:Follower){
    if(follower.getZIndex() == front_zIndex)
        return
    // for(let i=0;i<followers.length;i++){
    //     e.follower.setZIndex(front_zIndex)
    // }
    follower.setZIndex(++front_zIndex)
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


export class Follower{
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


export class ElementFollower extends Follower{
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
