package com.negresco.finance.security

import android.os.Build
import android.os.Bundle
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.view.WindowManager
import android.widget.Button
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.fragment.app.FragmentActivity
import java.security.KeyStore
import java.util.concurrent.atomic.AtomicBoolean
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** DEBUG only. Explicit fixed-data provisioning and existing-only read.
 * No JS results, real entries, automatic recovery or financial permission.
 */
class SyntheticDebugPersistentFinanceActivity : FragmentActivity() {
  companion object { private val busy = AtomicBoolean(false) }
  private lateinit var ledger: SyntheticDebugPersistentLedger
  private lateinit var navigation: SyntheticFinanceSectionNav
  private lateinit var label: TextView
  private lateinit var save: Button
  private lateinit var read: Button
  private lateinit var append: Button
  private lateinit var customForm: SyntheticCustomEntryForm
  private lateinit var searchForm: SyntheticCustomEntrySearchForm
  private lateinit var searchOutput: TextView
  private lateinit var historyPanel: SyntheticHistoryResultsPanel
  private lateinit var changeForm: SyntheticCustomEntryChangeForm
  private lateinit var recoverButton: Button
  private lateinit var inspectButton: Button
  private lateinit var dashboardButton: Button
  private lateinit var dashboardMonth: android.widget.EditText
  private lateinit var dashboardPanel: SyntheticFinancialDashboardPanel
  private lateinit var reportFrom: android.widget.EditText
  private lateinit var reportTo: android.widget.EditText
  private lateinit var reportButton: Button
  private lateinit var reportOutput: TextView
  private lateinit var choosePdf: Button
  private lateinit var writePdf: Button
  private lateinit var abandonPdf: Button
  private lateinit var pdfStatus: TextView
  private var pdfOutcome:String?=null
  private var pickerPeriod: SyntheticFinancialPeriodReport.Period?=null
  private data class PdfDestination(val uri:android.net.Uri,val period:SyntheticFinancialPeriodReport.Period)
  private var destination:PdfDestination?=null
  private val pdfPicker=registerForActivityResult(androidx.activity.result.contract.ActivityResultContracts.CreateDocument("application/pdf")) { uri ->
    val period=pickerPeriod
    pickerPeriod=null
    destination=if(period!=null && uri!=null && uri.scheme=="content" &&
      android.provider.DocumentsContract.isDocumentUri(this,uri)) PdfDestination(uri,period) else null
    pdfOutcome=if(destination==null) "Exportação não iniciada. Um documento vazio pode ter sido criado pelo seletor." else null
    if(::writePdf.isInitialized) refresh(destination?.let { selected ->
      "Destino escolhido para "+selected.period.from+" a "+selected.period.to+". Confirme a exportação sem criptografia com biometria."
    } ?: pdfOutcome)
  }
  private enum class Action { CREATE, READ, APPEND, CUSTOM, SEARCH, EDIT, DELETE, RECOVER, INSPECT, DASHBOARD, REPORT, EXPORT_PDF }
  private val choices = linkedMapOf<SyntheticDebugFinancialLedger.Preset, CheckBox>()
  private var ownsAttempt = false
  private var currentAction:Action?=null
  private var ownsNewAlias = false
  private var epoch = 0L
  private var prompt: BiometricPrompt? = null
  private var envelope: ByteArray? = null
  private var cancelUnsent:(()->Boolean)?=null

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    ledger = SyntheticDebugPersistentLedger(this)
    val layout = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(32,48,32,32)
    }
    label = TextView(this).apply { textSize = 18f }
    layout.addView(label)
    navigation=SyntheticFinanceSectionNav(this) { _ ->
      destination=null
      pdfOutcome=null
      dashboardPanel.clear()
      reportOutput.text=""
      searchOutput.text=""
      searchForm.clear()
      historyPanel.clear()
      changeForm.clearSelection()
      refresh()
    }
    layout.addView(navigation.view)
    val storage=navigation.body(SyntheticFinanceSectionNav.Section.STORAGE)
    val dashboard=navigation.body(SyntheticFinanceSectionNav.Section.DASHBOARD)
    val entries=navigation.body(SyntheticFinanceSectionNav.Section.ENTRIES)
    val history=navigation.body(SyntheticFinanceSectionNav.Section.HISTORY)
    val reports=navigation.body(SyntheticFinanceSectionNav.Section.REPORTS)
    val recovery=navigation.body(SyntheticFinanceSectionNav.Section.RECOVERY)
    for (preset in SyntheticDebugFinancialLedger.Preset.entries) {
      val choice = CheckBox(this).apply { text = preset.label; isSaveEnabled = false }
      choices[preset] = choice
      storage.addView(choice)
    }
    save = Button(this).apply {
      text = "Salvar demonstração criptografada"
      setOnClickListener { begin(Action.CREATE) }
    }
    read = Button(this).apply {
      text = "Reabrir demonstração salva"
      setOnClickListener { begin(Action.READ) }
    }
    append = Button(this).apply {
      text = "Adicionar lançamentos fictícios ao banco salvo"
      setOnClickListener { begin(Action.APPEND) }
    }
    storage.addView(save)
    storage.addView(read)
    storage.addView(append)
    dashboardMonth = android.widget.EditText(this).apply {
      hint = "Mês do dashboard (AAAA-MM)"
      setSingleLine(true)
      filters = arrayOf(android.text.InputFilter.LengthFilter(7))
      isSaveEnabled = false
      setText(java.time.YearMonth.now().toString())
    }
    dashboardButton = Button(this).apply {
      text = "Consultar dashboard com biometria"
      setOnClickListener { begin(Action.DASHBOARD) }
    }
    dashboard.addView(dashboardMonth)
    dashboard.addView(dashboardButton)
    dashboardPanel = SyntheticFinancialDashboardPanel(this)
    dashboard.addView(dashboardPanel.view)
    fun dateField(hintText:String)=android.widget.EditText(this).apply {
      hint=hintText; setSingleLine(true)
      filters=arrayOf(android.text.InputFilter.LengthFilter(10))
      isSaveEnabled=false
    }
    reportFrom=dateField("Relatório: início (dd/mm/aaaa)").apply { installSyntheticDateDisplay() }
    reportTo=dateField("Relatório: fim (dd/mm/aaaa)").apply { installSyntheticDateDisplay() }
    reportButton=Button(this).apply {
      text="Consultar relatório com biometria"
      setOnClickListener { begin(Action.REPORT) }
    }
    reportOutput=TextView(this).apply { isSaveEnabled=false }
    reports.addView(reportFrom); reports.addView(reportTo); reports.addView(reportButton); reports.addView(reportOutput)
    choosePdf=Button(this).apply {
      text="Escolher destino PDF fictício (sem criptografia)"
      setOnClickListener { choosePdfDestination() }
    }
    writePdf=Button(this).apply {
      text="Confirmar exportação PDF com biometria"
      setOnClickListener { begin(Action.EXPORT_PDF) }
    }
    pdfStatus=TextView(this).apply { isSaveEnabled=false }
    abandonPdf=Button(this).apply {
      text="Cancelar destino selecionado"
      setOnClickListener {
        if(!ownsAttempt && pickerPeriod==null && destination!=null) {
          destination=null
          pdfOutcome="Destino cancelado. Nenhum conteúdo financeiro foi gravado por esta seleção; um arquivo vazio pode permanecer."
          refresh(pdfOutcome)
        }
      }
    }
    reports.addView(choosePdf); reports.addView(pdfStatus); reports.addView(writePdf); reports.addView(abandonPdf)
    customForm = SyntheticCustomEntryForm(this) { begin(Action.CUSTOM) }
    entries.addView(customForm.view)
    searchForm = SyntheticCustomEntrySearchForm(this) { begin(Action.SEARCH) }
    history.addView(searchForm.view)
    searchOutput = TextView(this).apply { isSaveEnabled = false }
    history.addView(searchOutput)
    historyPanel=SyntheticHistoryResultsPanel(this) { row ->
      if(!ownsAttempt && read.isEnabled && navigation.selected==SyntheticFinanceSectionNav.Section.HISTORY) {
        if(changeForm.select(row)) refresh("Lançamento selecionado. Confira os campos antes de editar ou excluir.")
        else refresh("Existe uma alteração não confirmada. Confira a operação anterior.")
      }
    }
    history.addView(historyPanel.view)
    changeForm = SyntheticCustomEntryChangeForm(this) { remove -> begin(if(remove) Action.DELETE else Action.EDIT) }
    history.addView(changeForm.view)
    recoverButton = Button(this).apply {
      text = "Recuperar operação com biometria"
      setOnClickListener { begin(Action.RECOVER) }
    }
    recovery.addView(recoverButton)
    inspectButton=Button(this).apply {
      text="Conferir tentativas incertas com biometria"
      setOnClickListener { begin(Action.INSPECT) }
    }
    recovery.addView(inspectButton)
    recovery.addView(TextView(this).apply {
      text="A conferência consulta o banco atual sem gravar. Tentativas ausentes são liberadas; pendentes exigem recuperação. Não comprova ausência de restauração de uma cópia antiga."
    })
    layout.addView(Button(this).apply { text = "Voltar"; setOnClickListener { finish() } })
    setContentView(ScrollView(this).apply { addView(layout) })
    refresh()
    if(read.isEnabled) navigation.select(SyntheticFinanceSectionNav.Section.DASHBOARD)
  }

  private fun store(): KeyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
  private fun state(): SyntheticDebugPersistentLedger.State {
    val fileState = ledger.state()
    val keyPresent = store().containsAlias(SyntheticDebugPersistentLedger.ALIAS)
    return when {
      fileState == SyntheticDebugPersistentLedger.State.ABSENT && !keyPresent -> fileState
      fileState == SyntheticDebugPersistentLedger.State.READY && keyPresent -> fileState
      else -> SyntheticDebugPersistentLedger.State.HOLD
    }
  }

  private fun refresh(message: String? = null) {
    val state = runCatching { state() }.getOrDefault(SyntheticDebugPersistentLedger.State.HOLD)
    val supported = Build.VERSION.SDK_INT >= 30
    save.isEnabled = supported && !ownsAttempt && state == SyntheticDebugPersistentLedger.State.ABSENT
    read.isEnabled = supported && !ownsAttempt && state == SyntheticDebugPersistentLedger.State.READY
    append.isEnabled = read.isEnabled
    customForm.refresh(read.isEnabled)
    searchForm.refresh(read.isEnabled)
    changeForm.refresh(read.isEnabled)
    recoverButton.isEnabled = read.isEnabled
    inspectButton.isEnabled=read.isEnabled && (customForm.uncertainRequest()!=null || changeForm.uncertainRequest()!=null)
    dashboardButton.isEnabled = read.isEnabled
    dashboardMonth.isEnabled = read.isEnabled
    val selectedPdf=destination
    val selectingPdf=pickerPeriod!=null || selectedPdf!=null
    listOf(reportFrom,reportTo,reportButton).forEach { it.isEnabled=read.isEnabled && !selectingPdf }
    choosePdf.isEnabled=read.isEnabled && !selectingPdf
    writePdf.isEnabled=read.isEnabled && destination!=null
    abandonPdf.isEnabled=read.isEnabled && destination!=null
    pdfStatus.text=when {
      pickerPeriod!=null -> "Etapa 1/2: selecione o destino. Nenhum PDF financeiro foi gravado."
      selectedPdf!=null -> "Etapa 2/2: destino escolhido para "+selectedPdf.period.from+" a "+selectedPdf.period.to+
        ". O arquivo pode estar vazio. Confirme a exportação com biometria."
      else -> pdfOutcome ?: "Etapa 1/2: escolha o destino. Etapa 2/2: confirme com biometria antes de abrir o arquivo."
    }
    navigation.refresh(!ownsAttempt && pickerPeriod==null)
    choices.values.forEach { it.isEnabled = save.isEnabled || append.isEnabled }
    label.text = "DEBUG: somente valores fictícios.\n" + (if (!supported) "Requer Android 11 ou superior." else message ?: when(state) {
      SyntheticDebugPersistentLedger.State.ABSENT -> "Nenhuma demonstração salva."
      SyntheticDebugPersistentLedger.State.READY -> "Demonstração existente. Confirme a biometria para abrir."
      SyntheticDebugPersistentLedger.State.HOLD -> "Estado incompleto ou chave indisponível. Nenhum dado será substituído."
    })
  }

  private fun choosePdfDestination() {
    if(!read.isEnabled || !hasWindowFocus() || ownsAttempt || pickerPeriod!=null ||
      navigation.selected!=SyntheticFinanceSectionNav.Section.REPORTS) return
    destination=null
    pdfOutcome=null
    val period=try {
      SyntheticFinancialPeriodReport.Period(
        requireNotNull(SyntheticCustomEntrySearch.date(SyntheticEntryDraft.normalizeDateInput(reportFrom.text.toString()))),
        requireNotNull(SyntheticCustomEntrySearch.date(SyntheticEntryDraft.normalizeDateInput(reportTo.text.toString()))))
    } catch(_:Exception) { refresh("Informe um período válido para o PDF."); return }
    android.app.AlertDialog.Builder(this)
      .setTitle("Exportar relatório fictício?")
      .setMessage("O PDF será gravado fora do banco criptografado, sem senha. O local escolhido poderá sincronizar ou compartilhar o arquivo. Cancelamentos podem deixar um documento vazio.")
      .setNegativeButton("Cancelar") { _,_ -> refresh() }
      .setPositiveButton("Escolher destino") { _,_ ->
        if(!ownsAttempt && !isFinishing && !isDestroyed && pickerPeriod==null) {
          pickerPeriod=period
          refresh("Aguardando escolha do destino.")
          dashboardPanel.clear(); searchOutput.text=""; reportOutput.text=""
          try { pdfPicker.launch("Negresco-Finance-FICTICIO-"+period.from+"-"+period.to+".pdf") }
          catch(_:Exception) { pickerPeriod=null; pdfOutcome="Seletor indisponível. Exportação não iniciada."; refresh(pdfOutcome) }
        }
      }.show()
  }

  private fun begin(action: Action) {
    val create = action == Action.CREATE
    if (ownsAttempt || isFinishing || isDestroyed || !hasWindowFocus() ||
        Build.VERSION.SDK_INT < 30 || pickerPeriod!=null) return
    val section=when(action) {
      Action.CREATE,Action.READ,Action.APPEND -> SyntheticFinanceSectionNav.Section.STORAGE
      Action.CUSTOM -> SyntheticFinanceSectionNav.Section.ENTRIES
      Action.SEARCH,Action.EDIT,Action.DELETE -> SyntheticFinanceSectionNav.Section.HISTORY
      Action.DASHBOARD -> SyntheticFinanceSectionNav.Section.DASHBOARD
      Action.REPORT,Action.EXPORT_PDF -> SyntheticFinanceSectionNav.Section.REPORTS
      Action.RECOVER,Action.INSPECT -> SyntheticFinanceSectionNav.Section.RECOVERY
    }
    if(navigation.selected!=section) return
    val exportTarget=if(action==Action.EXPORT_PDF) destination ?: return else null
    destination=null
    dashboardPanel.clear()
    reportOutput.text=""
    val selected = choices.filterValues { it.isChecked }.keys.toSet()
    if (action == Action.APPEND && selected.isEmpty()) {
      refresh("Selecione ao menos um lançamento fictício ainda não registrado.")
      return
    }
    val filter = try {
      if (action == Action.SEARCH) searchForm.prepare() else null
    } catch (_: Exception) {
      refresh("Confira os filtros e a página da pesquisa.")
      return
    }
    val month = try {
      if (action == Action.DASHBOARD) {
        val raw = dashboardMonth.text.toString()
        require(raw.matches(Regex("[0-9]{4}-[0-9]{2}")))
        java.time.YearMonth.parse(raw).also { require(it.year in 1900..2100) }
      } else null
    } catch (_: Exception) {
      refresh("Informe um mês válido no formato AAAA-MM.")
      return
    }
    val period=try {
      if(action==Action.REPORT) SyntheticFinancialPeriodReport.Period(
        requireNotNull(SyntheticCustomEntrySearch.date(SyntheticEntryDraft.normalizeDateInput(reportFrom.text.toString()))),
        requireNotNull(SyntheticCustomEntrySearch.date(SyntheticEntryDraft.normalizeDateInput(reportTo.text.toString()))))
      else null
    } catch (_:Exception) {
      refresh("Informe datas válidas em ordem, com até 366 dias de período.")
      return
    }
    val inspections=if(action==Action.INSPECT)
      listOfNotNull(customForm.uncertainRequest(),changeForm.uncertainRequest()) else emptyList()
    if(action==Action.INSPECT && inspections.isEmpty()) { refresh("Nenhuma tentativa local para conferir."); return }
    if (!busy.compareAndSet(false,true)) return
    searchOutput.text = ""
    val customPending = try {
      if (action == Action.CUSTOM) customForm.prepare() else null
    } catch (error:SyntheticEntryDraft.FormError) {
      busy.set(false)
      refresh(requireNotNull(error.message))
      return
    } catch (_: Exception) {
      busy.set(false)
      refresh("Confira valor, categoria, descrição e data fictícios.")
      return
    }
    val change = try {
      if (action == Action.EDIT || action == Action.DELETE) changeForm.prepare(action == Action.DELETE) else null
    } catch (error:SyntheticEntryDraft.FormError) {
      busy.set(false)
      refresh(requireNotNull(error.message))
      return
    } catch (_: Exception) {
      busy.set(false)
      refresh("Confira o ID, a revisão e os campos da alteração fictícia.")
      return
    }
    historyPanel.clear()
    changeForm.clearSelection()
    cancelUnsent=when(action) {
      Action.CUSTOM -> { { customForm.cancelBeforeDispatch() } }
      Action.EDIT,Action.DELETE -> { { changeForm.cancelBeforeDispatch() } }
      else -> null
    }
    ownsAttempt = true
    currentAction=action
    if(action==Action.EXPORT_PDF) pdfOutcome="Etapa 2/2: aguardando biometria. Nenhum conteúdo foi gravado por esta tentativa."
    val ticket = ++epoch
    refresh("Autenticação necessária.")
    try {
      check(BiometricManager.from(this).canAuthenticate(
        BiometricManager.Authenticators.BIOMETRIC_STRONG) == BiometricManager.BIOMETRIC_SUCCESS)
      val cipher = Cipher.getInstance("AES/GCM/NoPadding")
      val name = SyntheticDebugPersistentLedger.ALIAS
      if (create) {
        check(state() == SyntheticDebugPersistentLedger.State.ABSENT)
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore")
        generator.init(KeyGenParameterSpec.Builder(name,
          KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
          .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
          .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
          .setKeySize(256)
          .setUserAuthenticationRequired(true)
          .setUserAuthenticationParameters(0,KeyProperties.AUTH_BIOMETRIC_STRONG)
          .setInvalidatedByBiometricEnrollment(true).build())
        val key = generator.generateKey()
        ownsNewAlias = true
        cipher.init(Cipher.ENCRYPT_MODE,key)
      } else {
        check(state() == SyntheticDebugPersistentLedger.State.READY)
        val key = store().getKey(name,null) as? SecretKey ?: error("missing key")
        val frame = ledger.envelope()
        envelope = frame
        cipher.init(Cipher.DECRYPT_MODE,key,GCMParameterSpec(128,frame.copyOfRange(0,12)))
      }
      prompt = BiometricPrompt(this,mainExecutor,object: BiometricPrompt.AuthenticationCallback() {
        override fun onAuthenticationError(code: Int, errString: CharSequence) {
          if (ownsAttempt && epoch == ticket) {
            val cancelled=code==BiometricPrompt.ERROR_NEGATIVE_BUTTON ||
              code==BiometricPrompt.ERROR_USER_CANCELED || code==BiometricPrompt.ERROR_CANCELED
            finishAttempt(if(cancelled) "Autenticação cancelada." else "Autenticação indisponível. Operação bloqueada.")
          }
        }
        override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
          if (!ownsAttempt || epoch != ticket) return
          ++epoch
          try {
            check(result.cryptoObject?.cipher === cipher)
            // Auth-per-use Keystore operations must not consume AAD before the biometric token.
            cipher.updateAAD(SyntheticDebugPersistentLedger.aad)
            val message = when(action) {
              Action.CREATE -> {
                ledger.provision(cipher,selected)
                "Demonstração salva. Reabra com nova biometria para conferir."
              }
              Action.READ -> ledger.reopen(cipher,requireNotNull(envelope))
              Action.APPEND -> "Lançamentos fictícios registrados.\n" +
                ledger.append(cipher,requireNotNull(envelope),selected)
              Action.CUSTOM -> {
                val request=requireNotNull(customPending)
                customForm.markDispatched(request)
                ledger.appendCustom(cipher,requireNotNull(envelope),request)
              }
              Action.SEARCH -> {
                val snapshot=ledger.searchSnapshot(cipher,requireNotNull(envelope),requireNotNull(filter))
                historyPanel.render(snapshot)
                if(snapshot.pending) "Operação pendente: recupere antes de alterar."
                else "Selecione um lançamento no resultado para gerenciar."
              }
              Action.EDIT, Action.DELETE -> {
                val request=requireNotNull(change)
                changeForm.markDispatched(request)
                ledger.changeCustom(cipher,requireNotNull(envelope),request)
              }
              Action.INSPECT -> {
                val results=ledger.inspectOperations(cipher,requireNotNull(envelope),inspections)
                results.forEach {
                  customForm.resolve(it)
                  changeForm.resolve(it)
                }
                results.joinToString("\n") {
                  it.request.kind.name+": "+when(it.resolution) {
                    SyntheticCustomOperationRecovery.Resolution.COMMITTED -> "gravação confirmada no banco atual."
                    SyntheticCustomOperationRecovery.Resolution.PENDING -> "pendente; use Recuperar operação."
                    SyntheticCustomOperationRecovery.Resolution.ABSENT -> "ausente no banco atual; formulário liberado."
                  }
                }
              }
              Action.RECOVER -> {
                val recovered=ledger.recoverSnapshot(cipher,requireNotNull(envelope))
                customForm.reconcile(recovered.receipt)
                changeForm.reconcile(recovered.receipt)
                recovered.summary
              }
              Action.REPORT -> ledger.periodReport(cipher,requireNotNull(envelope),requireNotNull(period))
              Action.EXPORT_PDF -> {
                val target=requireNotNull(exportTarget)
                val bytes=ledger.periodPdf(cipher,requireNotNull(envelope),target.period)
                try {
                  requireNotNull(contentResolver.openOutputStream(target.uri,"w")).use { stream ->
                    stream.write(bytes); stream.flush()
                  }
                } finally { bytes.fill(0) }
                "PDF fictício enviado ao destino selecionado. Confira o arquivo no gerenciador de documentos."
              }
              Action.DASHBOARD -> {
                val snapshot=ledger.dashboardSnapshot(cipher,requireNotNull(envelope),requireNotNull(month))
                dashboardPanel.render(snapshot)
                "Dashboard fictício atualizado. Consulte os indicadores abaixo."
              }
            }
            if (action == Action.CUSTOM) customForm.confirmed(requireNotNull(customPending))
            if (change != null) changeForm.confirmed(change)
            if (action == Action.CREATE || action == Action.APPEND) choices.values.forEach { it.isChecked = false }
            if (action == Action.SEARCH) {
              finishAttempt("Pesquisa concluída. Confira o resultado abaixo.")
              searchOutput.text = message
            } else if(action==Action.REPORT) {
              finishAttempt("Relatório fictício concluído. Consulte abaixo.")
              reportOutput.text=message
            } else finishAttempt(message)
          } catch (_: Exception) {
            historyPanel.clear()
            dashboardPanel.clear()
            finishAttempt(if(action==Action.EXPORT_PDF)
              "Exportação não confirmada. O destino pode conter um arquivo vazio ou incompleto."
              else "Operação não confirmada. Reabra o banco para conferir o histórico antes de tentar novamente.")
          }
          catch (_: UnsatisfiedLinkError) { historyPanel.clear(); dashboardPanel.clear(); finishAttempt("SQLCipher indisponível. Operação bloqueada.") }
        }
      })
      prompt?.authenticate(BiometricPrompt.PromptInfo.Builder()
        .setTitle(when(action) {
          Action.CREATE -> "DEBUG: salvar dados fictícios"
          Action.READ -> "DEBUG: abrir dados fictícios"
          Action.APPEND -> "DEBUG: adicionar lançamentos fictícios"
          Action.CUSTOM -> "DEBUG: registrar lançamento personalizado"
          Action.SEARCH -> "DEBUG: consultar histórico fictício"
          Action.EDIT -> "DEBUG: corrigir lançamento fictício"
          Action.DELETE -> "DEBUG: excluir lançamento fictício"
          Action.RECOVER -> "DEBUG: conferir ou recuperar operação anterior"
          Action.INSPECT -> "DEBUG: conferir tentativas sem gravar"
          Action.DASHBOARD -> "DEBUG: consultar indicadores financeiros fictícios"
          Action.REPORT -> "DEBUG: consultar relatório por período"
          Action.EXPORT_PDF -> "DEBUG: exportar PDF fictício sem criptografia"
        })
        .setSubtitle(when(action) {
          Action.CUSTOM -> "Registrar "+SyntheticDebugFinancialLedger.formatCents(requireNotNull(customPending).entry.cents)
          Action.EDIT -> "Confirmar novo valor "+SyntheticDebugFinancialLedger.formatCents(requireNotNull(requireNotNull(change).replacement).cents)
          Action.DELETE -> "Excluir do saldo ativo · revisão "+requireNotNull(change).expectedRevision
          else -> "Confirmação biométrica por operação"
        })
        .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
        .setNegativeButtonText("Cancelar").build(),BiometricPrompt.CryptoObject(cipher))
    } catch (_: Exception) { finishAttempt("Proteção nativa indisponível. Operação bloqueada.") }
  }

  private fun finishAttempt(message: String) {
    ++epoch
    val action=currentAction
    val released=cancelUnsent?.invoke()==true
    val uncertain=when(action) {
      Action.CUSTOM -> customForm.uncertainRequest()!=null
      Action.EDIT,Action.DELETE -> changeForm.uncertainRequest()!=null
      else -> false
    }
    currentAction=null
    cancelUnsent=null
    prompt?.cancelAuthentication()
    prompt = null
    envelope?.fill(0)
    envelope = null
    var cleanupFailed = false
    // Only a new key owned by this attempt, and only before any storage exists.
    // Partial or ready storage always retains its key and must not be overwritten.
    if (ownsNewAlias) {
      try {
        if (ledger.state() == SyntheticDebugPersistentLedger.State.ABSENT) {
          val ks = store()
          ks.deleteEntry(SyntheticDebugPersistentLedger.ALIAS)
          check(!ks.containsAlias(SyntheticDebugPersistentLedger.ALIAS))
        }
      } catch (_: Exception) { cleanupFailed = true }
    }
    ownsNewAlias = false
    if (ownsAttempt) { ownsAttempt = false; busy.set(false) }
    val feedback=when {
      cleanupFailed -> "Limpeza da chave incompleta. Operação bloqueada."
      released -> message+" Nenhuma gravação desta tentativa foi iniciada."
      uncertain -> message+" Existe uma tentativa anterior não confirmada. Use Recuperação para conferir sem gravar."
      else -> message
    }
    if(action==Action.EXPORT_PDF) pdfOutcome=feedback+
      (if(feedback.startsWith("PDF fictício enviado")) "" else " O destino pode conter um arquivo vazio ou incompleto.")
    refresh(feedback)
  }

  override fun onStop() {
    destination=null
    pdfOutcome=null
    reportOutput.text=""
    reportFrom.text.clear(); reportTo.text.clear()
    dashboardPanel.clear()
    searchOutput.text = ""
    searchForm.clear()
    historyPanel.clear()
    changeForm.clearSelection()
    if (ownsAttempt) finishAttempt("Sessão encerrada. Reabra com biometria.")
    else refresh()
    super.onStop()
  }

  override fun onDestroy() {
    destination=null; pickerPeriod=null; pdfOutcome=null
    historyPanel.clear()
    changeForm.clearSelection()
    reportOutput.text=""
    dashboardPanel.clear()
    if (ownsAttempt) finishAttempt("Sessão encerrada.")
    super.onDestroy()
  }
}
