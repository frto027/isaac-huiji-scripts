import { calculateEcharts } from "./eval";

let cut_value_re = new RegExp("^-?[0-9\\.]+$")
let replace_e = new RegExp("(\\.[0-9]*?)0+e")
export function cut_value(value:number, show_percent:boolean, cut_tail_zero /* 全部按照cut处理 */= false, in_mathjax /* 在mathjax上下文中，百分号需要转义 */ = false):string{
    /* 这个函数用于将value转换为string */
    let tail_txt = ""
    if(show_percent){
        if(in_mathjax)
            tail_txt = "\\%"
        else
            tail_txt = "%"
        value = value * 100
    }

    if(Math.abs(value - (value | 0)) < 0.00000001){
        //确认是整数，而且小于2的32次方
        if(Math.abs(value) < 100000)
            return value.toFixed(0) + tail_txt
        return value.toExponential(2).replace("e+","e").replace(replace_e,"$1e").replace(".e","e") + tail_txt
    }

    if(Math.abs(value) >= 100000){
        // 100000+ 输出 1.23e4这样的数字
        return value.toExponential(2).replace("e+","e").replace(replace_e,"$1e").replace(".e","e") + tail_txt
    }

    if(Math.abs(value) >= 1){
        // 1 ~ 100000 保留两位小数
        let ret = value.toFixed(2)
        return ret + tail_txt
        // let tail = ret.length
        // while(ret[tail-1] == '0')
        //     tail--
        // if(ret[tail-1]=='.')
        //     tail--
        // return ret.substring(0, tail) + tail_txt
    }
    if(Math.abs(value) >= 0.0001){
        // 0.0001 ~ 1 保留4位小数
        let ret = value.toFixed(4)
        return ret + tail_txt
        // let tail = ret.length
        // while(ret[tail-1] == '0')
        //     tail--
        // if(ret[tail-1]=='.')
        //     tail--
        // return ret.substring(0, tail) + tail_txt
    }
    // 剩下的...太小了，随便吧
    return value.toExponential(4).replace("e+","e").replace(replace_e,"$1e").replace(".e","e") + tail_txt
}

export class MathJaxHelper{
    static mathJaxUpdateTimeout?: ReturnType<typeof setTimeout>
    static queues:Set<Element> = new Set()
    static updateMathJax(elems:Array<Element>){
        var W: any = window
        for(let i=0;i<elems.length;i++){
            this.queues.add(elems[i])
        }
        // update mathjax expression
        if(MathJaxHelper.mathJaxUpdateTimeout != undefined){
            clearTimeout(MathJaxHelper.mathJaxUpdateTimeout)
        }
        MathJaxHelper.mathJaxUpdateTimeout = setTimeout(function(){
            MathJaxHelper.mathJaxUpdateTimeout = undefined
            let arg:Element[] = []
            MathJaxHelper.queues.forEach(v=>arg.push(v))
            W.MathJax.typeset(arg)
            calculateEcharts()
        },100)

    }
}
