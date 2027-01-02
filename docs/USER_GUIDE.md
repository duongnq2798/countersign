# User guide

For people who use [the app](https://countersignpq.com/app). No knowledge of cryptography is needed.

- [Before you start](#before-you-start)
- [Create a protected Safe](#create-a-protected-safe)
- [Protect a Safe you already have](#protect-a-safe-you-already-have)
- [Put money in](#put-money-in)
- [Make a payment](#make-a-payment)
- [Pay someone regularly](#pay-someone-regularly)
- [Add a second approver](#add-a-second-approver)
- [When something goes wrong](#when-something-goes-wrong)

## Before you start

You need a browser with a wallet, for example OKX Wallet or MetaMask, a little OKB on X Layer for the fee, paper and a pen.

There are two kinds of key:

- **Owner keys** are the wallets you already use.
- **The approval key** is new. The app makes it on your device. Best is a device that holds no owner wallet. Its spare is **24 words on paper**.

A payment needs both kinds. The 24 words belong to this app only. They are not the words of your wallet, and **the app never asks for your wallet's words**.

## Create a protected Safe

1. Open [the app](https://countersignpq.com/app) and press **Create a protected Safe**. Connect your wallet.
2. Add the other owners, and choose how many must sign.
3. Press **Make my keys**, then **Show the words** when nobody can see your screen. Write the 24 words on paper, in order. The app asks for three of them, to be sure.
4. Choose a passphrase of at least 12 characters. It locks the approval key on this device. Press **Finish**.
5. Check everything, then press **Sign and create**. Your wallet signs once and sends one transaction. X Layer's fee is about 0.00003 OKB.

**Better: keep the approval key on a phone.** On a computer, press **Make the key on a phone** in step 3 instead.

1. Press **Send 0.0002 OKB**. It lets the phone pay X Layer's fees for about 50 approvals. The phone needs no wallet.
2. Scan the code with the phone's camera. On the phone, write the 24 words on paper and choose the passphrase.
3. Both screens now show seven words. Compare all seven. If they are the same, press **All seven are the same** on the computer, then **Sign and create**.

The computer never sees the approval key. The code holds the new Safe's address and the key to that small amount for fees, and nothing that could move the Safe's money.

Keep the phone's page open until it says **The Safe is protected**. If it says that the Safe uses another key, do not put money in.

On iPhone, Safari can delete a page's keys after 7 days without a visit. The phone's page offers **Copy link** for this: add the page to your Home Screen, open it from there and paste the link under **I have a Safe**.

**Do not close a page before its key is locked with the passphrase:** until then the key exists only there. After that your progress is kept on that device, and you can finish later. The Safe's address is shown before it exists. Do not send money to it until it is created.

## Protect a Safe you already have

1. Open the app and press **Find my Safes with my wallet**, or paste the address and press **Open**.
2. Press **Protect this Safe**, then **Make my keys**. Write down the 24 words, answer the three questions, choose a passphrase and press **Finish**. This publishes the public keys and costs a small fee.
3. Press **Sign and propose**, and send the link to the other owners. Everyone compares the seven check words. If even one differs, stop.
4. When enough owners have signed, send it. The address, the owners and the money stay as they are.

## Put money in

A new Safe shows **Put money in** on its page. Later you find it under **New payment**, when the Safe does not hold enough. Type an amount and press **Send from my wallet**. You can also send OKB or USDT0 from anywhere else to the Safe's address, on X Layer.

## Make a payment

1. Press **New payment** and choose the currency.
2. Write one payee on each line: address, comma, amount. You can paste rows from a spreadsheet.
3. Press **Sign as an owner**. If other owners have to sign, send them the link. An owner who took OKX's post-quantum upgrade signs with the new key on Safe 1.5.0, or presses **Approve on-chain as an owner**. On older versions only the second way works. It costs X Layer's fee.
4. Read what the payment does. Then **slide to approve** and give your passphrase.

"Paid" appears when X Layer has carried it out, on every screen that has the payment open. That page is then the receipt, and **Copy link** shares it. **History** shows every payment and how it was approved.

If the page says **We cannot confirm this**, X Layer has a record of the payment, but the record does not show that the money moved. Do not accept such a page as proof from anybody. Look at the transaction itself.

Under the payee the order says if this Safe paid that address before. A red box means the address only looks like an earlier one: the same start and end, something else in between. Do not approve it before you have checked the address with the person you want to pay. The slider waits a few seconds while this is checked.

The app also explains common requests to a contract your Safe runs, such as a new owner, a role, a pause or new code. It can read the request, not what the contract will do with it. Approve one only if you know the contract and every address shown. What the app cannot explain, it does not let you approve.

If you do not recognise a payment, press **Something is wrong with this payment**, then **Refuse**, on the device that holds the approval key. After that only the 24 words can approve it. Then press **Cancel this payment**, so that later payments do not wait behind it.

## Pay someone regularly

When you make a payment, choose under **Pay again without asking** how often it may repeat: each day, week or month, and until when. You approve that once. After that the owners alone can send it again inside those limits. **Regular payments** lists these rules, and you can stop any of them.

## Add a second approver

A second phone or computer with an approval key of its own. You choose what it is for:

- **Either one is enough.** A spare. If one device is lost, or its holder is away, the other one still approves. Either can also refuse or object alone, so choose somebody you trust with that.
- **Both must approve.** Two people agree on every payment. One stolen or mistaken device pays nobody. If one device is lost, only the 24 words on paper can approve.

You need the device that approves now, the paper with the 24 words, and the owners for one signature.

1. On the device that approves now, open the Safe, then **Safety**, and press **Add a second approver**. Choose **Either one is enough** or **Both must approve**. Then press **Show the code**, or **Send 0.0002 OKB** if the fee comes from your wallet.
2. Scan the code with the second device, or send its holder the link. There, press **Make my key** and choose a passphrase. There are no new 24 words: the same paper covers both.
3. Both screens show seven words. Compare all seven. If the other person is somewhere else, read them to each other on a call. If all are the same, press **All seven are the same**.
4. Type the 24 words and your passphrase, and press **Confirm the second approver**.
5. The owners sign, and you approve. The second device then says **This device can approve now**.

Regular payments stop when the keys change. Approve those you still want again.

### When both must approve

1. The first approver slides to approve. Their screen says **You approved. Now the other approver** and shows a code.
2. The second approver finds the payment in their list, or scans the code. It says that one approver has approved. They slide too, and the payment runs at once if the owners have signed.
3. The receipt says **Approved by two keys**.

Either of the two can refuse a payment alone. The first approval holds for at least 7 days, and the screen shows until when.

To change between the two ways, press **Keep only this device as approver**, then add the other one again and choose.

To go back to one, open **Safety** on the device that stays and press **Keep only this device as approver**. The owners sign. Then approve it with the paper key, which the other device cannot refuse.

## When something goes wrong

| What happened | What to do |
|---|---|
| One of two approvers is lost | Press **Keep only this device as approver** under **Safety** on the other one, and approve that with the 24 words. Then add a new one |
| The only device is lost, or its passphrase is forgotten | Approve with the 24 words, and make new keys under **Safety** |
| The paper is lost | Make new keys under **Safety** while you still have the device |
| Both are lost | The owners announce an exit under **Safety**. It takes 7 to 30 days |
| The app warns that someone is trying to remove your protection | If it was not your team, press **Object** now, then move the money with an approved payment |
| An owner's wallet was stolen | The thief cannot pay from the Safe alone. Replace that owner in Safe's own app. That change needs your approval too |
| The browser refuses fingerprint or face | Use a passphrase. It is the first choice on that screen |

What the protection does and does not cover is in the [security model](SECURITY.md).
