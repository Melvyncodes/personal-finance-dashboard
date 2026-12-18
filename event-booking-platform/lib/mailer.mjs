import nodemailer from 'nodemailer';
export function localMailer(port){
 if(!port) return null;
 const num=Number(port);
 if(!Number.isInteger(num)||num<1||num>65535)throw Error('Invalid LOCAL_SMTP_PORT');
 const transport=nodemailer.createTransport({host:'127.0.0.1',port:num,ignoreTLS:true,connectionTimeout:3000,socketTimeout:4000});
 return async m=>transport.sendMail({
  from:'Seat Signal Lab <lab@example.test>',
  // The sink must not forward. Recipients are always reserved, non-deliverable names.
  to:'rsvp-preview@example.test',
  subject:m.subject,text:m.body+'\nLab preview (no mail sent to attendee).'
 });
}
