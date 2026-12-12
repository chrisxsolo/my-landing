import {it,expect} from 'vitest';
import {randomUUID} from 'node:crypto';
import {db,newGallery,request} from './support';
it('reuses existing booking, invoice and contract associations without creating a client',async()=>{
 const email=`gallery-${randomUUID()}@example.invalid`;
 const session=await db.from('client_sessions').insert({client_email:email,client_name:'Alex Rivera',session_type:'couples',session_date:'2027-02-12T23:00:00Z',location:'Ocean Beach'}).select('*').single();expect(session.error).toBeNull();
 const invoice=await db.from('invoices').insert({client_session_id:session.data.id,client_email:email,client_name:'Alex Rivera'}).select('id').single();expect(invoice.error).toBeNull();
 const contract=await db.from('contracts').insert({invoice_id:invoice.data!.id,client_email:email,client_name:'Alex Rivera',title:'Local test contract'}).select('id').single();expect(contract.error).toBeNull();
 const gallery=await newGallery({client_session_id:session.data.id});
 expect(gallery.client_name).toBe('Alex Rivera');expect(gallery.client_email).toBe(email);expect(gallery.session_date).toBe('2027-02-12');expect(gallery.location).toBe('Ocean Beach');expect(gallery.invoice_id).toBe(invoice.data!.id);expect(gallery.contract_id).toBe(contract.data!.id);
 const count=await db.from('client_sessions').select('id',{count:'exact',head:true}).eq('client_email',email);expect(count.count).toBe(1);
 const options=await request(`/api/admin/galleries/options?q=${encodeURIComponent(email)}`);expect(options.data.clients.some((c:{email:string})=>c.email===email)).toBe(true);
 const unchanged=await db.from('client_sessions').select('gallery_url').eq('id',session.data.id).single();expect(unchanged.data!.gallery_url).toBeNull();
});
it('preserves set references, cover and manual ordering while hiding photos from clients',async()=>{
 const {upload,drain,publish}=await import('./support');const gallery=await newGallery({privacy:'unlisted'});
 const a=await upload(gallery.id,'same.jpg'),b=await upload(gallery.id,'same.jpg');await drain();
 const setA=(await request(`/api/admin/galleries/${gallery.id}/sets`,'POST',{name:'Portraits'})).data.set;
 const setB=(await request(`/api/admin/galleries/${gallery.id}/sets`,'POST',{name:'Favorites of the photographer'})).data.set;
 for(const set of [setA,setB])expect((await request(`/api/admin/galleries/${gallery.id}/photos`,'PATCH',{action:'copy',photo_ids:[a.id],set_id:set.id})).response.status).toBe(200);
 expect((await db.from('gallery_photo_sets').select('*').eq('photo_id',a.id)).data).toHaveLength(2);
 const removed=await request(`/api/admin/galleries/${gallery.id}/photos`,'PATCH',{action:'move',photo_ids:[a.id],set_id:null});expect(removed.response.status).toBe(200);
 expect((await db.from('gallery_photo_sets').select('*').eq('photo_id',a.id)).data).toHaveLength(0);
 await request(`/api/admin/galleries/${gallery.id}/photos`,'PATCH',{action:'copy',photo_ids:[a.id],set_id:setA.id});
 await request(`/api/admin/galleries/${gallery.id}`,'PATCH',{cover_photo_id:a.id});
 await request(`/api/admin/galleries/${gallery.id}/photos`,'PATCH',{action:'reorder',photo_ids:[b.id,a.id]});
 await publish(gallery.id);
 const photos=await request(`/api/galleries/${gallery.slug}/photos`,'GET',undefined,'');expect(photos.data.photos.map((p:{id:string})=>p.id)).toEqual([b.id,a.id]);
 const cover = async () => (await request(`/api/galleries/${gallery.slug}`, 'GET', undefined, '')).data.gallery.cover_url;
 const coverMatches = async (photoId: string) => {
   const { data } = await db.from('gallery_photos').select('derivatives').eq('id',photoId).single().throwOnError();
   return new URL(await cover()).pathname.endsWith('/' + data.derivatives.fullscreen.key);
 };
 const hide = async (id: string) => {
   const result = await request(`/api/admin/galleries/${gallery.id}/photos`, 'PATCH', { action:'hide', photo_ids:[id] });
   expect(result.response.status).toBe(200);
 };
 // An explicit cover wins over manual ordering. Hiding it must expose only
 // the remaining visible photograph. No visible originals means no cover.
 expect(await coverMatches(a.id)).toBe(true);
 await hide(a.id);
 expect(await coverMatches(b.id)).toBe(true);
 await hide(b.id);
 expect(await cover()).toBeNull();
 expect((await request(`/api/galleries/${gallery.slug}/photos?set_id=${setA.id}`,'GET',undefined,'')).data.photos).toHaveLength(0);
});
