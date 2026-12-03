# Backend experimental de mouse e teclado no Linux

O daemon `--kde` disponibiliza o backend, mas sempre inicia **pausado**. A UI oferece
**Dispositivos**, com ações **Ativar**, **Pausar** e **Acesso** no cartão
de cada cadastro salvo. Abrir o app, carregar perfis e detectar janelas não ativa
captura física. Reiniciar o daemon também não retoma uma captura anterior.

Consulte também os [critérios de compatibilidade e modelos validados](devices.md#compatibilidade-de-remapeamento).

## Escopo do mouse

Uma interface física com funções de mouse por vez, selecionada por ID de cadastro.
O daemon resolve o ID no inventário udev atual: o frontend não fornece caminhos.
Interfaces compostas de mouse e teclado, como a do Logitech G PRO Wireless, são
aceitas quando oferecem BTN_LEFT e os eixos relativos X/Y. Anunciar KEY_A ou
controles multimídia não invalida um mouse. Interfaces virtuais, saídas do app e
teclados sem ponteiro são recusados nesse slot de mouse. O descritor aberto tem seu número de
dispositivo conferido novamente.
O cadastro pode associar receptor, cabo e Bluetooth ao mesmo conjunto de ações.
Após ativação, o daemon acompanha as interfaces e usa a primeira conexão disponível
na prioridade salva. A troca encerra e libera a captura anterior antes de abrir a
nova; desconectar todas mantém a espera por uma conexão vinculada. O reconhecimento
usa impressão digital udev, com limite de porta física quando não há identidade
individual. Veja [cadastro e conexões](devices.md#conexões-do-mesmo-dispositivo).
Ausência de janela/foco pausa e cancela a retomada automática; ativar exige foco
identificado pela ponte KWin.
Bloqueio, inatividade da sessão e suspensão também pausam o remapeamento via
logind. O retorno exige ativação explícita; falha do monitor impede a captura.
Veja [comportamento e validação da sessão](session-lifecycle.md).

São preservados movimentos relativos, rolagem (incluindo alta resolução) e botões
sem mapeamento. Os códigos simbólicos 1/3/2 correspondem a BTN_LEFT/RIGHT/MIDDLE;
8 a 12 correspondem a BTN_SIDE/EXTRA/FORWARD/BACK/TASK. Outros controles ainda não
podem ser remapeados pelo backend. Teclas e controles multimídia da interface
compartilhada passam pelo motor sem remapeamento. ABS_VOLUME é replicado na saída
com seus limites originais; outros eixos absolutos e tipos de entrada desconhecidos
continuam recusados. Capacidades LED e REP anunciadas pelo HID++ não impedem
a captura: feedback de LEDs e configuração de repetição pelo host não são
espelhados. Repetições físicas EV_KEY com valor 2 continuam sendo encaminhadas
para teclas sem mapeamento.

Ações: tecla/atalho físico Linux, outro botão e desativação. Teclas são códigos
físicos, não texto Unicode ou mudança de layout; o layout do sistema determina o
caractere. Há aliases Ctrl, Shift, Alt, Super, Left etc. e KEY_* abaixo de BTN_0.
Atalhos vazios, desconhecidos e com aliases duplicando a mesma tecla são recusados.
Atalhos disparados por botões do mouse não são repetidos pelo motor;
pressionar/soltar e estado mantido para jogos são emitidos. Para origem de teclado,
a repetição física é transformada na repetição da última tecla do destino.

## Transporte e recuperação

Usa [evdev 0.13.2](https://docs.rs/evdev/0.13.2/evdev/) com APIs seguras: o código do
projeto mantém `unsafe_code = forbid`. Uma tarefa lê o mouse por evdev em modo não
bloqueante e envia quadros para uma saída uinput própria. A captura EVIOCGRAB só é
feita depois de validar a interface, compilar o plano e criar a saída virtual.
Exige todos os botões soltos ao ativar. Se outro remapeador já possui o dispositivo,
a captura é recusada; pause o Keymasq nesse mouse antes de ativar nosso backend.

A tarefa de entrada aguarda disponibilidade do evdev com `poll`, sem espera fixa
entre leituras. Um `eventfd` acorda a mesma espera para troca de perfil, pausa e
encerramento, mesmo com mouse/teclado parado. A espera tem como prazo a próxima
verificação de autorização (100ms); esse prazo não atrasa a entrada, pois eventos e
comandos acordam a tarefa antes dele. Essa verificação é só a leitura de um indicador:
a consulta ao registro de revogação roda em outra thread
([acesso aos dispositivos](device-access.md)). O fluxo independe da espera KWin de 500ms.
Quadros são emitidos ao SYN_REPORT, preservando a ordem e os limites dos relatórios.
Os buffers de quadro e saída são reutilizados; movimentos e rolagem são adicionados
diretamente à saída, sem criar um vetor para cada evento. A leitura percorre o
iterador evdev sem copiá-lo para um vetor intermediário.
SYN_DROPPED (fila do kernel cheia) não encerra a captura: o quadro parcial e o
restante da leitura são descartados, o estado físico das teclas é consultado no
kernel e o motor é ressincronizado. Saídas cujo controle físico já foi solto são
liberadas primeiro; pressionamentos perdidos são aplicados pelo plano atual;
controles bloqueados por troca de perfil continuam bloqueados enquanto estiverem
pressionados. Um Pause perdido com Ctrl e Alt pressionados ainda aciona a pausa de
emergência. Movimento relativo perdido não é recuperado. Cada estouro é contado e
registrado no log do daemon, no máximo uma vez a cada 10 segundos. A ressincronização é
coberta por testes do motor; o estouro real da fila não foi reproduzido em hardware.
Erro de leitura, falha ao consultar o estado, quadro acima de 4096 eventos ou falha
de saída encerram o remapeamento e liberam entrada/saída. Somente remoção física (ENODEV/ENXIO ou
fim do fluxo) permite a reconexão automática de uma captura previamente ativada;
outros erros exigem ativação explícita. Não há medição de latência de ponta a ponta;
a remoção da espera fixa não representa uma garantia de latência zero.

Validação da espera orientada a eventos (24 de outubro de 2026):

- `cargo test --workspace --all-features --locked --offline`: 90 testes passaram.
  Os novos testes usam sockets locais e eventfd para verificar entrada disponível,
  desconexão, notificações de controle acumuladas/concorrentes e o prazo de
  autorização sem depender de hardware ou permissões uinput.
- `cargo check --workspace --all-targets --all-features --locked --offline` e
  build release do daemon com `kde-dbus` passaram.
- Os testes isolados `--native-self-test` e `--keyboard-self-test`, executados no
  build release, pararam por EACCES ao abrir os nós virtuais antes de emitir
  eventos. Não houve captura física nem medição de latência ou CPU nesta rodada.

O motor calcula a ação no pressionamento e mantém referências por tecla de saída:
dois botões compartilhando Ctrl não o liberam enquanto o outro ainda precisa dele.
Uma troca de perfil libera ações alteradas e bloqueia o botão físico já pressionado
até sua soltura. Ações iguais continuam mantidas, incluindo arrastar com o botão
esquerdo. A saída nunca é realimentada ao motor.

Planos inválidos não substituem o anterior. Falha irrecuperável de I/O encerra o
backend. Uma troca de foco para perfil incompatível pausa o remapeamento e permite
acompanhar o novo perfil sem captura. Configuração inválida durante a recarga é
reportada e não substitui o plano anterior. Alterar cadastros de dispositivos pausa
a captura para exigir nova seleção explícita.

Pausar, SIGINT/Ctrl+C e SIGTERM liberam teclas sintéticas, destroem a saída e fecham
a captura. Fechar somente a UI mantém o daemon ativo. Encerramento abrupto fecha os
descritores no kernel, mas recuperação de cada aplicativo após remoção do dispositivo
virtual ainda requer validação com hardware. O backend de captura não instala regras nem altera ACLs/grupos e não roda como root.
O fluxo separado de [Gerenciar acesso](device-access.md) pode instalar regras
específicas após autenticação administrativa explícita.

## IPC e indicação de modo

`org.bindforge.Daemon.Input1` no caminho `/org/bindforge/Daemon`:

- `GetInputStatus() -> (u, b, s, s)`: versão 1, ativo, ID cadastrado e mensagem.
- `StartMouse(s) -> ()`: somente um cadastro de mouse conhecido pelo daemon.
- `PauseMouse() -> ()`: libera captura e saída.

Esses comandos não aceitam código, caminhos de dispositivo ou eventos arbitrários.
O cliente fixa o dono único do daemon. O campo `simulation` de Status1 agora também
aceita false, indicando remapeamento nativo habilitado; true significa entrada
pausada neste modo. O campo ativo permanece true durante a espera por reconexão
física, com o ID cadastrado preservado e uma mensagem de espera; **Pausar** cancela
essa intenção. Isso não significa que exista uma interface capturada durante a espera. Mudanças de modo e erros de entrada também publicam StatusChanged. A UI usa
esses eventos para renovar o estado de entrada, sem polling contínuo.

## Teste virtual isolado

```bash
cargo run -p bindforge-daemon --features kde-dbus -- --native-self-test
```

Cria somente duas fixtures uinput com nomes BindForge Test Input/Output.
Antes de emitir qualquer evento, o teste captura **ambos** os nós com exclusividade:
o motor recebe só a entrada de teste e um leitor de teste recebe só a saída. Leitores
observadores verificam que nenhum evento chegou a outros clientes. A exclusividade
segue o contrato [input_grab_device do kernel](https://docs.kernel.org/driver-api/input.html).
Não captura periféricos físicos e não troca o perfil/configuração do usuário.

Verifica botão lateral → V pressionar/soltar, troca para C enquanto o botão fica
pressionado, liberação de V e aplicação de C após soltar/repressionar. As fixtures
são destruídas durante a limpeza, com a entrada destruída antes de soltar seu grab,
e a saída protegida pelo leitor exclusivo até sua destruição.

**Limite encontrado nesta máquina:** a criação uinput foi permitida, mas a abertura
do novo `/dev/input/event29` foi negada (EACCES). O teste parou antes de emitir eventos
e a fixture foi removida. Não foram alteradas permissões para contornar isso. O
usuário posteriormente executou o teste isolado com sudo e informou PASS para
o fluxo completo de kernel. Na rodada física de 23 de outubro, a captura do
Logitech G PRO Wireless foi observada com o daemon como usuário comum; o usuário
confirmou os atalhos laterais sem teclas presas, a pausa/reativação pela UI, a
troca de ações entre Padrão e Arc Raiders (inclusive com um lateral pressionado)
e a pausa/reativação após desconectar o receptor. O encerramento com Ctrl+C e o
reinício pausado também foram confirmados. A saída virtual foi removida ao encerrar.
Veja as evidências e os limites no [registro da rodada física](hardware-validation.md).
O daemon de uso normal continua sendo executado sem sudo.


## Teclado físico

O mesmo InputSession contém dois slots independentes, um de mouse e outro de
teclado. Ambos começam pausados; StartMouse/StartKeyboard exigem cadastro salvo,
foco KWin autenticado e sessão logind disponível. Alterar o cadastro de um tipo
pausa apenas esse tipo; bloqueio, suspensão, perda da ponte KWin e reset pausam ambos.
Um evento autenticado de nenhuma janela ativa (área de trabalho ou transição do
KDE) seleciona o perfil Padrão e mantém a captura já ativada. Novas ativações
continuam exigindo uma janela em foco.
Status1.simulation é false enquanto qualquer slot estiver ativo. A UI e a bandeja
exibem e controlam o estado de cada tipo separadamente.

Uma interface de teclado alfanumérico por vez é aceita: ID_INPUT_KEYBOARD (ou
composta), conexão física e capacidades KEY_A, KEY_Z, KEY_ENTER e KEY_SPACE.
Interfaces virtuais, saídas BindForge, controles multimídia isolados, eixos absolutos
diferentes de ABS_VOLUME e tipos de evento não preservados são recusados.
A mesma interface composta não pode ocupar os dois slots ao mesmo tempo: o usuário
precisa pausar a captura atual antes de ativar o outro cadastro. A ativação exige
todas as teclas/botões soltos e usa as permissões existentes, sem conceder acesso.

Plan::compile_keyboard aceita apenas InputControl::Key. Nomes simbólicos e KEY_*
são convertidos em códigos Linux antes de aplicar a precedência específica/geral.
Dois aliases para a mesma origem no mesmo escopo são recusados. Ambos os planos
ativos são compilados antes de alterar qualquer worker; falha de compilação mantém
os mapas antigos, e falha de I/O durante aplicação pausa ambos os slots.

O motor mantém pressionamento e soltura balanceados, sem realimentar a saída.
EV_KEY valor 2 de origem remapeada de teclado repete somente a última tecla do
atalho, preservando modificadores; destinos de mouse, modificadores isolados e
Disabled não geram repetição. Teclas sem remapeamento, incluindo mídia da interface,
passam pelo motor. A saída anuncia também botões e eixos relativos X/Y para permitir
destinos de mouse. LED/REP de configuração do host não são espelhados; indicadores
de lock e comportamento de repetição do compositor exigem validação real.

Ctrl (esquerdo ou direito) + Alt (esquerdo ou direito) + Pause, pressionados na
origem física, encerram apenas o worker de teclado, independentemente dos mapas.
É necessário um novo pressionamento de Pause; eventos de repetição não ativam esse
atalho. A pausa libera as ações mantidas e destrói a saída antes de devolver a
entrada. Ele é reservado e não pode ser desativado por perfis.

Input1 mantém o contrato de mouse e acrescenta:

- GetKeyboardStatus() → (u, b, s, s): versão 1, ativo, ID cadastrado, mensagem.
- StartKeyboard(s) → (): somente cadastro de teclado conhecido pelo daemon.
- PauseKeyboard() → (): libera apenas a captura/saída de teclado.

O cliente verifica o método de estado antes de uma mutação e fixa o dono único do
daemon. Versões antigas retornam orientação de reinício; não há fallback que ative
um mouse quando o usuário escolhe teclado. O shell expõe get_keyboard_status,
start_keyboard e pause_keyboard, e a bandeja publica bindforge-keyboard-status.

### Validação desta etapa

Os testes cobrem compilação física/aliases/escopos, teclas ABNT2, repetição de
atalhos, modificadores físicos compartilhados, troca de perfil com tecla mantida,
desativação, pausa, emergência, validação de capacidades, exclusão mútua em
interfaces compostas e liberação das duas sessões em falhas. O bus privado cobre
os novos métodos e o monitor logind com ambas as ativações bloqueadas.

`cargo run -p bindforge-daemon --features kde-dbus --locked -- --keyboard-self-test`
reutiliza o isolamento de duas fixtures do teste de mouse. Verifica origem CapsLock
→ V, repetição e troca para C com a tecla mantida. Nesta máquina, parou por EACCES
na leitura do primeiro nó evdev virtual, antes de emitir qualquer evento.
O teste físico de teclado ainda não foi executado; nenhum teclado do usuário foi
capturado automaticamente durante o desenvolvimento.

### Permissão persistente opcional para o Aula F99

Após liberar temporariamente a leitura da interface, o usuário confirmou que o
remapeamento do Aula F99 funcionou. Isso confirma o caminho básico de captura e
aplicação do mapa; não substitui a rodada completa de repetição, lock/suspend e
desconexão com tecla pressionada.

Uma regra opt-in específica para o receptor USB 3554:fa09, interface 00, está em
[integrations/udev](../integrations/udev/README.md). Ela usa uaccess para a sessão
local ativa e não depende de eventN. A sintaxe e a correspondência foram verificadas
com udevadm; a instalação administrativa e a validação após reconexão ficam para
o usuário, pois sudo exige senha. O RPM e o daemon não instalam a regra.
