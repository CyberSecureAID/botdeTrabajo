/**
 * engine.js — Cycle Identification System v4
 * Full JS port of the Pine Script indicator. Zero dependencies.
 */
'use strict';

class RingBuffer {
  constructor(size) { this.size=size; this.buf=new Array(size).fill(NaN); this.head=0; this.count=0; }
  push(v){ this.buf[this.head]=v; this.head=(this.head+1)%this.size; if(this.count<this.size)this.count++; }
  get(i=0){ if(i>=this.count)return NaN; return this.buf[(this.head-1-i+this.size*2)%this.size]; }
}
function _sma(rb,p){ if(rb.count<p)return NaN; let s=0; for(let i=0;i<p;i++)s+=rb.get(i); return s/p; }
function _rma(prev,v,p){ return isNaN(prev)?v:(prev*(p-1)+v)/p; }
function _ema(prev,v,p){ const k=2/(p+1); return isNaN(prev)?v:v*k+prev*(1-k); }

class CycleEngine {
  constructor(cfg={}) {
    this.cfg={
      atrPeriod: cfg.atrPeriod??2, multiplier:cfg.multiplier??19.0,
      useWilder: cfg.useWilder??true, leverage:cfg.leverage??10.0,
      ema1:cfg.ema1??50, ema2:cfg.ema2??80, ema3:cfg.ema3??110,
      ema4:cfg.ema4??160, ema5:cfg.ema5??320, ema6:cfg.ema6??700,
    };
    this.TP1_PCT=25; this.TP2_PCT=50; this.SL_PCT=50;
    const mx=this.cfg.ema6+10;
    this._close=new RingBuffer(mx); this._high=new RingBuffer(mx); this._low=new RingBuffer(mx);
    this._tr=new RingBuffer(Math.max(this.cfg.atrPeriod+5,20));
    this._ema=[NaN,NaN,NaN,NaN,NaN,NaN];
    this._atrRma=NaN; this._arriba=NaN; this._abajo=NaN; this._tendency=1;
    this._pos={
      long:false,short:false,tp1HitLong:false,tp1HitShort:false,
      limitActiveLong:false,limitActiveShort:false,
      entryLong:NaN,limit2Long:NaN,limit3Long:NaN,tp1Long:NaN,tp2Long:NaN,
      entryShort:NaN,limit2Short:NaN,limit3Short:NaN,tp1Short:NaN,tp2Short:NaN,
    };
    this._bar=0; this._alerts=[];
  }

  update(candle) {
    this._alerts=[];
    const {high,low,close}=candle;
    this._close.push(close); this._high.push(high); this._low.push(low);
    const pc=this._close.get(1);
    const tr=isNaN(pc)?high-low:Math.max(high-low,Math.abs(high-pc),Math.abs(low-pc));
    this._tr.push(tr);
    this._atrRma=_rma(this._atrRma,tr,this.cfg.atrPeriod);
    const atr=this.cfg.useWilder?this._atrRma:_sma(this._tr,this.cfg.atrPeriod);
    const src=(high+low)/2, M=this.cfg.multiplier;
    let arriba=src-M*atr, abajo=src+M*atr;
    const pA=isNaN(this._arriba)?arriba:this._arriba;
    const pB=isNaN(this._abajo)?abajo:this._abajo;
    const prevTend=this._tendency;
    arriba=pc>pA?Math.max(arriba,pA):arriba;
    abajo=pc<pB?Math.min(abajo,pB):abajo;
    let tend=prevTend;
    if(prevTend===-1&&close>pB) tend=1;
    if(prevTend===1&&close<pA) tend=-1;
    this._arriba=arriba; this._abajo=abajo; this._tendency=tend;
    const buySignal=tend===1&&prevTend===-1;
    const sellSignal=tend===-1&&prevTend===1;
    const periods=[this.cfg.ema1,this.cfg.ema2,this.cfg.ema3,this.cfg.ema4,this.cfg.ema5,this.cfg.ema6];
    const emas=periods.map((p,i)=>{this._ema[i]=_ema(this._ema[i],close,p);return this._ema[i];});
    const pos=this._pos;

    if(buySignal){
      if(pos.short)this._closeShort();
      Object.assign(pos,{long:true,limitActiveLong:false,tp1HitLong:false,
        entryLong:close,limit2Long:close*0.975,limit3Long:close*0.950,
        tp1Long:close*1.025,tp2Long:close*1.050});
      this._emit('🟢 BUY SIGNAL — Entry: '+close.toFixed(4),'buy');
    }
    if(sellSignal){
      if(pos.long)this._closeLong();
      Object.assign(pos,{short:true,limitActiveShort:false,tp1HitShort:false,
        entryShort:close,limit2Short:close*1.025,limit3Short:close*1.050,
        tp1Short:close*0.975,tp2Short:close*0.950});
      this._emit('🔴 SELL SIGNAL — Entry: '+close.toFixed(4),'sell');
    }
    if(pos.long){
      if(!pos.limitActiveLong&&close<=pos.limit2Long){pos.limitActiveLong=true;this._emit('🛰️ Limit 2 activated (LONG) @ '+pos.limit2Long.toFixed(4),'warn');}
      if(pos.limitActiveLong&&!pos.tp1HitLong&&close>=pos.tp1Long){pos.tp1HitLong=true;this._emit('🎯 TP1 hit (LONG) @ '+pos.tp1Long.toFixed(4)+' · +'+this.TP1_PCT+'%','profit');}
      if(pos.limitActiveLong&&close>=pos.tp2Long){this._emit('🏁 TP2 hit (LONG) @ '+pos.tp2Long.toFixed(4)+' · +'+this.TP2_PCT+'% CLOSED','profit');this._closeLong();}
      else if(pos.limitActiveLong&&close<=pos.limit3Long){this._emit('🛑 SL hit (LONG) @ '+pos.limit3Long.toFixed(4)+' · -'+this.SL_PCT+'% CLOSED','loss');this._closeLong();}
    }
    if(pos.short){
      if(!pos.limitActiveShort&&close>=pos.limit2Short){pos.limitActiveShort=true;this._emit('🛰️ Limit 2 activated (SHORT) @ '+pos.limit2Short.toFixed(4),'warn');}
      if(pos.limitActiveShort&&!pos.tp1HitShort&&close<=pos.tp1Short){pos.tp1HitShort=true;this._emit('🎯 TP1 hit (SHORT) @ '+pos.tp1Short.toFixed(4)+' · +'+this.TP1_PCT+'%','profit');}
      if(pos.limitActiveShort&&close<=pos.tp2Short){this._emit('🟥 TP2 hit (SHORT) @ '+pos.tp2Short.toFixed(4)+' · +'+this.TP2_PCT+'% CLOSED','profit');this._closeShort();}
      else if(pos.limitActiveShort&&close>=pos.limit3Short){this._emit('🛑 SL hit (SHORT) @ '+pos.limit3Short.toFixed(4)+' · -'+this.SL_PCT+'% CLOSED','loss');this._closeShort();}
    }
    this._bar++;
    return{bar:this._bar,ts:candle.timestamp??Date.now(),close,high,low,
      trend:tend,trendLabel:tend===1?'BULLISH':'BEARISH',
      stUpper:arriba,stLower:abajo,buySignal,sellSignal,emas,atr,
      position:this._snap(),alerts:[...this._alerts]};
  }

  run(candles){ return candles.map(c=>this.update(c)); }
  setConfig(patch){ Object.assign(this.cfg,patch); }
  _closeLong(){ const p=this._pos; Object.assign(p,{long:false,limitActiveLong:false,tp1HitLong:false,entryLong:NaN,limit2Long:NaN,limit3Long:NaN,tp1Long:NaN,tp2Long:NaN}); }
  _closeShort(){ const p=this._pos; Object.assign(p,{short:false,limitActiveShort:false,tp1HitShort:false,entryShort:NaN,limit2Short:NaN,limit3Short:NaN,tp1Short:NaN,tp2Short:NaN}); }
  _emit(msg,type='info'){ this._alerts.push({msg,type,ts:Date.now()}); }
  _snap(){
    const p=this._pos;
    if(p.long) return{side:'LONG',entry:p.entryLong,limit2:p.limit2Long,sl:p.limit3Long,tp1:p.tp1Long,tp2:p.tp2Long,limitActive:p.limitActiveLong,tp1Hit:p.tp1HitLong};
    if(p.short) return{side:'SHORT',entry:p.entryShort,limit2:p.limit2Short,sl:p.limit3Short,tp1:p.tp1Short,tp2:p.tp2Short,limitActive:p.limitActiveShort,tp1Hit:p.tp1HitShort};
    return{side:'NONE'};
  }
}

if(typeof module!=='undefined'&&module.exports){module.exports={CycleEngine,RingBuffer};}
else{window.CycleEngine=CycleEngine;}
