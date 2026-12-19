import { ExprContext } from "./exprs";
import { MathJaxHelper, cut_value } from "./utils";

export class VarProviderCluster{
    static instance = new VarProviderCluster()

    maps = new Map<string, Array<VarProvider>>()
    register(provider:VarProvider){
        if(!this.maps.has(provider.varname))
            this.maps.set(provider.varname, [])
        this.maps.get(provider.varname)!.push(provider)
    }

    setValue(varname:string, value:number, isRandomValue = false){
        let changed = false
        if(!this.maps.has(varname))
            throw new Error("unknown varprovider for " + varname)
        for(let k of this.maps.get(varname)!){
            k.setValue(value, isRandomValue)
            changed = true
        }
        return changed
    }
}

export class VarProvider{
    static echartType = new Set(["line", "bar"])

    static lastTouchedVarProvider:VarProvider|undefined = undefined

    static mathJaxUpdateTimeout:number|undefined
    static globalDrawStartCallback?:()=>void

    input?:HTMLInputElement
    low:number
    high:number
    intOnly:boolean
    allow_overflow:boolean
    bias_curve: number[]
    intScale:number = 1
    varname:string
    init:number
    logicHint:string[] = []
    callback:()=>void // on value changed callback
    value:number = NaN
    rndType:string = "none"

    echartType:string|undefined

    highlightValues:number[] = []

    drawStarted = false

    percentElem:HTMLElement
    textElem:HTMLElement
    clickElement:HTMLElement

    isLocked = false
    lockBtn:HTMLElement|undefined

    helpBtn:HTMLElement

    readonly = false
    constructor(elem:Element, callback:()=>void){
        this.callback = callback

        elem.innerHTML = `
            <div class='mathvar-input-container'>
                <div class="mathvar-text">text</div>
                <div class="mathvar-percent"></div>
                <div class="mathvar-click"></div>
            </div>
            <button class='mathvar-lock-btn btn btn-sm btn-link'><i class="fa fa-unlock"></i></button>
            <sup><a class='mathvar-help-btn btn btn-sm btn-link' style="display:none" href='/wiki/帮助:公式计算器'><i class="fa fa-question-circle-o"></i></a></sup>
        `
        
        let container:HTMLElement = elem.querySelector(".mathvar-input-container")!
        this.textElem = elem.querySelector(".mathvar-text")!
        this.percentElem = elem.querySelector(".mathvar-percent")!
        this.lockBtn = elem.querySelector(".mathvar-lock-btn")!
        this.helpBtn = elem.querySelector(".mathvar-help-btn")!
        
        let clickOverlay = elem.querySelector(".mathvar-click")!
        this.clickElement = clickOverlay as HTMLElement
        
        
        // input!.innerHTML = "<input class='mathvar-inputbox form-control' style='display:inline;width:70px;border-radius:5px' type='number'>"
        // let inputBox = elem.querySelector(".mathvar-inputbox")
        // this.input = inputBox as HTMLInputElement
        this.low = +(elem.getAttribute("data-mathvar-low") || "0")
        this.init = +(elem.getAttribute("data-mathvar-init") || "1")
        this.high = +(elem.getAttribute("data-mathvar-high") || "10")
        this.intOnly = elem.getAttribute("data-mathvar-int") == "true" || elem.getAttribute("data-mathvar-int") == "1"
        this.allow_overflow = elem.getAttribute("data-allow-overflow") == "true" || elem.getAttribute("data-allow-overflow") == "1" 
        this.rndType = elem.getAttribute("data-mathvar-rnd") ?? "none"
        this.varname =  elem.getAttribute("data-mathvar") || "?"
        this.logicHint = (elem.getAttribute("data-logichint") || "").split(",")

        this.bias_curve = []
        if(elem.hasAttribute("data-touch-bias")){
            for(let v of elem.getAttribute("data-touch-bias")!.split(",")){
                let vv = +v;
                if(isFinite(vv)){
                    this.bias_curve.push(vv)
                }
            }
        }

        if(this.logicHint.length > 0 && this.logicHint[this.logicHint.length-1] == ""){
            this.logicHint.pop()
        }
        this.echartType = elem.getAttribute('data-mathvar-echarttype') ?? undefined
        if(!VarProvider.echartType.has(this.echartType!))
            this.echartType = undefined

        if(this.rndType == 'rnd'){
            container.style.width = '140px'
        }
        {
            let highlights_str = (elem.getAttribute("data-highlight") || "").split(",")
            for(let i=0;i<highlights_str.length;i++){
                let s = highlights_str[i]
                if(s != ""){
                    this.highlightValues.push(+s)
                }
            }
        }

        this.setValue(this.init)

        this.textElem.innerText = "   \\(" + this.varname + "\\)"
        if(this.rndType != "none"){
            this.textElem.innerHTML = '&nbsp;<i class="fa fa-random"></i>' + this.textElem.innerHTML
        }
        this.textElem.innerHTML = '<i class="fa fa-calculator"></i>' + this.textElem.innerHTML
        MathJaxHelper.updateMathJax([this.textElem])
        let me = this
        

        let value_init:number|undefined = undefined
        let need_trigger_mouse_click = true
        clickOverlay.addEventListener('mousemove',function(this: HTMLElement, ev:MouseEvent){
            if(me.readonly)
                return;
            if((ev.buttons & 1) == 0) return;
            if(!me.drawStarted) me.start_draw();
            var percent = (ev.offsetX)/this.clientWidth;
            var value = me.p2v(percent)
            if(value_init == undefined){
                value_init = value
                need_trigger_mouse_click = true
                return
            }else if(value_init != value){
                need_trigger_mouse_click = false
            }
            me.setClusterValueOrValue(value)
            me.callback()
            if(VarProvider.lastTouchedVarProvider == undefined || !(VarProvider.lastTouchedVarProvider.isLocked))
                VarProvider.lastTouchedVarProvider = me
        } as any);
        clickOverlay.addEventListener("mouseup",function(){
            if(!me.drawStarted) me.start_draw();
            value_init = undefined
            if(need_trigger_mouse_click){
               me.rnd() 
            }
            need_trigger_mouse_click = true
            if(VarProvider.lastTouchedVarProvider == undefined || !(VarProvider.lastTouchedVarProvider.isLocked))
                VarProvider.lastTouchedVarProvider = me
        })
        
        let touch_relative_point_x:number = NaN;
        let touch_identifier:number|undefined = undefined;
        
        clickOverlay.addEventListener("click",function(){
            if(!me.drawStarted) me.start_draw();
        })

        clickOverlay.addEventListener('touchstart', function(ev:TouchEvent){
            if(!me.drawStarted){
                me.start_draw()
            }
            if(me.readonly) return;
            if(touch_identifier) return;
            if(ev.targetTouches.length == 0) return;
            touch_identifier = ev.targetTouches[0].identifier;
            touch_relative_point_x = ev.targetTouches[0].pageX;

            need_trigger_mouse_click = true;
            value_init = undefined
            if(VarProvider.lastTouchedVarProvider == undefined || !(VarProvider.lastTouchedVarProvider.isLocked))
                VarProvider.lastTouchedVarProvider = me
        } as any);
        clickOverlay.addEventListener('touchmove',function(ev:TouchEvent){
            if(me.readonly || touch_identifier == undefined) return;
            for(var i=0;i<ev.changedTouches.length;i++){
                if(ev.changedTouches[i].identifier == touch_identifier){
                    var offset = ev.changedTouches[i].pageX - touch_relative_point_x;
                    touch_relative_point_x = ev.changedTouches[i].pageX;
                    offset /= clickOverlay.clientWidth;
                    var percent = me.v2p(me.value) + offset;
                    if(percent > 1) percent = 1;
                    if(percent < 0) percent = 0;
                    if(value_init == undefined){
                        value_init = percent
                    }else if(value_init != percent){
                        need_trigger_mouse_click = false
                    }
                    me.setClusterValueOrValue(me.p2v(percent));
                    me.callback()
                    if(ev.cancelable)
                        ev.preventDefault();
                }
            }
        } as any);
        clickOverlay.addEventListener('touchend',function(ev:TouchEvent){
            if(touch_identifier == undefined) return;
            for(var i=0;i<ev.changedTouches.length;i++){
                if(ev.changedTouches[i].identifier == touch_identifier){
                    touch_identifier = undefined;
                }
            }
            if(need_trigger_mouse_click){
                value_init = undefined
                if(VarProvider.lastTouchedVarProvider == undefined || !(VarProvider.lastTouchedVarProvider.isLocked))
                    VarProvider.lastTouchedVarProvider = me
                me.rnd()
            }
        } as any);
        
        clickOverlay.addEventListener('dblclick',function(ev){
            if(!me.drawStarted) me.start_draw()
            let w:any = window

            ev.preventDefault();
            if(me.readonly) return;
            var v = prompt('输入值');
            if(v == undefined) return;
            if(!(new RegExp('^-?[0-9\\.]+$').exec(v))){
                w.$message.warning("需要输入数字！");
                return;
            }
            var vNum = +v;
            if(Number.isNaN(vNum)){
                w.$message.warning("需要输入数字！");
                return;
            }
            // if(v < low) v = low;
            // if(v > high) v = high;
            me.setClusterValueOrValue(vNum);
            me.callback()
            if(VarProvider.lastTouchedVarProvider == undefined || !(VarProvider.lastTouchedVarProvider.isLocked))
                VarProvider.lastTouchedVarProvider = me
        });

        this.lockBtn.addEventListener("click",()=>{
            if(!me.drawStarted) me.start_draw()

            if(this.isLocked){
                this.unlock()
            }else{
                if(VarProvider.lastTouchedVarProvider && VarProvider.lastTouchedVarProvider.isLocked){
                    VarProvider.lastTouchedVarProvider.unlock()
                }
                if(VarProvider.lastTouchedVarProvider != this){
                    VarProvider.lastTouchedVarProvider = this
                    me.callback()
                }
                this.lock()    

            }
        })

        // elem.querySelector(".mathvar-inc")?.addEventListener("click",()=>{
        //     this.setValue(1+ +this.input.value)
        //     this.callback()
        // })
        // elem.querySelector(".mathvar-dec")?.addEventListener("click",()=>{
        //     this.setValue(+this.input.value - 1)
        //     this.callback()
        // })
        // this.input.addEventListener("change",()=>{
        //     this.setValue(+this.input.value)
        //     this.callback()
        // })
    }

    getEchartType():string{
        if(this.echartType)
            return this.echartType
        if(this.intOnly)
            return 'bar'
        return 'line'
    }
    showHelp(){
        this.helpBtn.style.display = 'inline-block'
    }

    lock(){
        if(this.isLocked){
            return
        }
        this.isLocked = true
        if(this.lockBtn)
            this.lockBtn.innerHTML = '<i class="fa fa-lock"></i>'
    }
    unlock(){
        if(!this.isLocked){
            return
        }
        this.isLocked = false
        if(this.lockBtn)
            this.lockBtn.innerHTML = '<i class="fa fa-unlock"></i>'
    }

    hideLockBtn(){
        this.lockBtn?.remove()
        this.lockBtn = undefined
    }

    start_draw(){
        this.drawStarted = true
        if(VarProvider.globalDrawStartCallback){
            VarProvider.globalDrawStartCallback()
        }
        if(this.rndType != "none"){
            this.rnd()
        }else{
            this.setValue(this.init)
        }
    }

    rnd(){
        if(this.rndType == "rnd"){
            if(this.intOnly){
                this.setClusterValueOrValue(0|(Math.random() * (this.high - this.low + 1) + this.low), true)
            }else{
                this.setClusterValueOrValue(Math.random() * (this.high - this.low) + this.low, true)
            }
            this.callback()
        }
    }
    p2v(p:number){
        if(this.bias_curve.length > 1){
            // 0,1,2,3,4,length=5
            // 0 1/5 2/5  3/5  4/5  5/5
            let sp = p * (this.bias_curve.length-1) // 0.0 ~ 4.0
            let segment = Math.floor(sp) // 0~3
            if(segment < 0) segment = 0;
            if(segment > this.bias_curve.length-2) segment = this.bias_curve.length-2
            let percent_inside_segment = sp - segment;
            if(percent_inside_segment < 0) percent_inside_segment = 0;
            if(percent_inside_segment > 1) percent_inside_segment = 1;
            return this.bias_curve[segment] + (this.bias_curve[segment+1] - this.bias_curve[segment]) * percent_inside_segment;
        }
        return this.low + (this.high - this.low) * p;
    };
    static clamp(v:number, low:number, high: number){
        if(v < low) return low;
        if(v > high) return high;
        return v;
    }
    v2p(v:number){
        if(this.bias_curve.length > 1){
            if(v <= this.bias_curve[0]){
                return 0;
            }
            let base_percent = 0;
            let segment_bias = 1 / (this.bias_curve.length-1)
            for(let i=0;i<this.bias_curve.length-1;i++){
                if(v <= this.bias_curve[i+1]){
                    return VarProvider.clamp(base_percent + segment_bias * (v - this.bias_curve[i]) / (this.bias_curve[i+1]-this.bias_curve[i]), 0, 1)
                }else{
                    base_percent += segment_bias
                }
            }
            return 1;
        }
        return VarProvider.clamp((v-this.low) / (this.high - this.low), 0, 1);
    };

    hintText(v:number){
    	if(this.intOnly) v = Math.round(v / this.intScale) * this.intScale;
        if(this.intOnly && v >= 0 && v < this.logicHint.length){
            return this.varname + '←' + this.logicHint[v];
        }
        let r = cut_value(v, false, true, true)
        return this.varname + '=' +  r;
    };

    setClusterValueOrValue(i:number, isRandomValue:boolean = false){
        if(!VarProviderCluster.instance.setValue(this.varname, i,isRandomValue))
            this.setValue(i, isRandomValue)
    }

    setValue(i:number, isRandomValue:boolean = false){
        if(!this.allow_overflow){
            if(i > this.high) i = this.high
            if(i < this.low) i = this.low
        }
        this.value = i
        if(this.intOnly) i = Math.round(i / this.intScale) * this.intScale

        let p = this.v2p(i)
        this.percentElem.style.width = (100 * (+p)) + "%"
        this.textElem.innerText = "\\(" + this.hintText(i) + "\\)"
        if(this.rndType != "none"){
            if (isRandomValue) {
                this.textElem.innerHTML = '<i class="fa fa-random mathver-random-highlight"></i>&nbsp;&nbsp;' + this.textElem.innerHTML;
            }
            else {
                this.textElem.innerHTML = '<i class="fa fa-random mathver-random-default"></i>&nbsp;&nbsp;' + this.textElem.innerHTML;
            }
        }
        MathJaxHelper.updateMathJax([this.textElem])
    }

    getAlighedValue(){
        if(this.intOnly){
            return Math.round(this.value / this.intScale) * this.intScale
        }else{
            return this.value
        }

    }

    updateContext(){
        ExprContext.ctx.set(this.varname, this.getAlighedValue())
    }

    forEachValues(func:(v:number)=>void, step = 200){
        if(this.intOnly){
            for(let i=Math.ceil(this.low / this.intScale); i<=Math.floor(this.high / this.intScale);i+=1){
                func(i * this.intScale)
            }
        }else{
            for(let i=0;i<step;i++){
                func(this.p2v(i/(step-1)))
            }
        }
    }
}