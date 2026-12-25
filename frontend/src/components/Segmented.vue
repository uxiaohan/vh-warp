<template>
  <div class="segmented" role="tablist" :aria-label="label" ref="segEl">
    <span class="seg-ind" :style="indStyle"></span>
    <button v-for="o in options" :key="o.value" type="button"
      :class="{active:modelValue===o.value}" @click="pick(o.value)">{{ o.label }}</button>
  </div>
</template>
<script setup>
import { ref, onMounted, onBeforeUnmount, nextTick, watch } from 'vue'
const props=defineProps({modelValue:{type:String,required:true},options:{type:Array,required:true},label:{type:String,default:''}})
const emit=defineEmits(['update:modelValue'])
const segEl=ref(null), indStyle=ref({})
function move(){
  const seg=segEl.value; if(!seg||!seg.offsetWidth)return
  const btns=[...seg.querySelectorAll('button')]
  const btn=btns[props.options.findIndex(o=>o.value===props.modelValue)]||btns[0]
  if(btn)indStyle.value={left:btn.offsetLeft+'px',width:btn.offsetWidth+'px'}
}
function pick(v){ emit('update:modelValue',v); nextTick(move) }
watch(()=>props.modelValue,()=>nextTick(move))
let ro=null
onMounted(()=>{ nextTick(move); window.addEventListener('resize',move)
  /* 页面隐藏时挂载量不到宽度，变可见（切到该页）时 ResizeObserver 触发重测，选中指示块才落位 */
  if(window.ResizeObserver&&segEl.value){ ro=new ResizeObserver(()=>move()); ro.observe(segEl.value) } })
onBeforeUnmount(()=>{ window.removeEventListener('resize',move); ro?.disconnect() })
defineExpose({refresh:move})
</script>
