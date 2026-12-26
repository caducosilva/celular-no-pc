![Celular no PC](documentacao/imagens/capa.png)

# Celular no PC

Mostra a tela do Android no computador e deixa usar com teclado e mouse. Com cabo ou sem: basta ler um QR code.

| | |
| :-- | :-- |
| Computador | Windows ou Linux |
| Celular | Android 11 ou mais novo para usar sem cabo |
| Precisa de | [Node.js 20](https://nodejs.org/) ou mais novo, `adb` e [scrcpy 2.0](https://github.com/Genymobile/scrcpy) ou mais novo |
| Feito com | Next.js e TypeScript |
| Licença | [MIT](LICENSE) |

![Painel](documentacao/imagens/tela.png)

## Começar

```bat
winget install Google.PlatformTools
winget install Genymobile.scrcpy
git clone https://github.com/caducosilva/celular-no-pc.git
cd celular-no-pc
ABRIR.bat
```

No Linux, use `scripts/0 - Abrir Painel.sh`. Na primeira vez ele baixa as dependências; depois abre direto no navegador. Fechar a janela preta desliga o painel.

## Usar

1. No celular, ative **Configurações > Opções do desenvolvedor > Depuração sem fio**.
2. No painel, clique em **Gerar QR code** e leia com **Parear dispositivo com código QR**.
3. Clique em **Abrir espelhamento**.

Com o cabo USB e a depuração USB ligada, o celular aparece sozinho.

## Como funciona

```text
 celular  <---- mesma rede Wi-Fi ou cabo ---->  computador
                                                    |
                                  adb: encontra, pareia e conecta
                                                    |
                                  scrcpy: mostra a tela e envia
                                          teclado e mouse
                                                    |
                                  painel em 127.0.0.1, só para você
```

## Segurança

O painel só aceita acesso do próprio computador. Pedidos vindos de outro aparelho da rede ou de outro site são recusados.

## Problemas

| Aconteceu | Faça |
| :-- | :-- |
| `adb não encontrado` | Instale pelo comando acima e recarregue a página |
| O celular fica em "pareando" | Coloque os dois na mesma rede e gere outro QR code |
| `scrcpy desatualizado` | Instale a versão nova. A que vem no Ubuntu e no Debian é antiga demais |

Quem for mexer no código deve ler o [CONTRIBUTING.md](CONTRIBUTING.md).

## Histórico

| Data | Mudança |
| :-- | :-- |
| 26/12/2026 | Visual novo, tema escuro único e documentação refeita |

## Apoie

Se ajudou, um Pix é bem-vindo: `f74458dc-2a36-49bd-9250-1cef4365ebb8`

Feito por [Carlos Eduardo](https://github.com/caducosilva), sob licença [MIT](LICENSE).
