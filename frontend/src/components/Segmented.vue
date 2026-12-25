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
  const seg=segEl.value; if(!seg)return
  const btns=[...seg.querySelectorAll('button')]
  const btn=btns[props.options.findIndex(o=>o.value===props.modelValue)]||btns[0]
  if(btn)indStyle.value={left:btn.offsetLeft+'px',width:btn.offsetWidth+'px'}
}
function pick(v){ emit('update:modelValue',v); nextTick(move) }
watch(()=>props.modelValue,()=>nextTick(move))
onMounted(()=>{ nextTick(move); window.addEventListener('resize',move) })
onBeforeUnmount(()=>window.removeEventListener('resize',move))
defineExpose({refresh:move})
</script>
