<template>
<section id="auth">
  <div class="card auth-card">
    <div class="logo-mark" aria-hidden="true" v-html="IC.logo"></div>
    <h1>Vh-Warp 管理台</h1>
    <p class="sub">{{ setup?'首次访问，请设置管理员密码后进入管理台。':'登录后管理你的 WARP 局域网代理节点。' }}</p>
    <form class="auth-form" novalidate @submit.prevent="submit">
      <div class="field">
        <label for="auth-pw">{{ setup?'设置管理员密码':'管理员密码' }}</label>
        <div class="input-wrap">
          <input class="input has-eye" id="auth-pw" v-model="pw" :type="show?'text':'password'"
            :placeholder="setup?'设置密码（至少 8 位）':'输入密码'"
            :autocomplete="setup?'new-password':'current-password'">
          <button type="button" class="eye" aria-label="显示或隐藏密码" @click="show=!show" v-html="show?IC.eyeOff:IC.eye"></button>
        </div>
      </div>
      <div v-if="setup" class="field">
        <label for="auth-pw2">再次输入密码</label>
        <div class="input-wrap">
          <input class="input has-eye" id="auth-pw2" v-model="pw2" :type="show2?'text':'password'" placeholder="确认密码（至少 8 位）" autocomplete="new-password">
          <button type="button" class="eye" aria-label="显示或隐藏密码" @click="show2=!show2" v-html="show2?IC.eyeOff:IC.eye"></button>
        </div>
        <span class="hint">密码至少 8 位，设置后用于登录管理台。</span>
      </div>
      <button type="submit" class="btn btn-primary" ref="submitBtn">
        <span>{{ setup?'设置密码并进入':'进入管理台' }}</span>
        <span v-html="IC.arrowRight"></span>
      </button>
    </form>
  </div>
  <div class="auth-foot">
    <span class="pill"><span class="dot ok"></span>Web <span class="mono">{{ S.webPort }}</span></span>
    <span class="pill">代理 <span class="mono">{{ S.proxyPort }}</span> · SOCKS5 + HTTP</span>
  </div>
</section>
</template>
<script setup>
import { ref, computed } from 'vue'
import { S, IC, submitAuth } from '../store.js'
const pw=ref(''),pw2=ref(''),show=ref(false),show2=ref(false),submitBtn=ref(null)
const setup=computed(()=>S.authMode==='setup')
async function submit(){
  if(await submitAuth(pw.value,pw2.value,submitBtn.value)){pw.value='';pw2.value=''}
}
</script>
