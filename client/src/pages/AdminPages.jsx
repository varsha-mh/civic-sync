import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api, { imageUrl } from '../api';
import Layout from '../components/Layout';

export function AdminHome(){
 const [stats,setStats]=useState(null);
 useEffect(()=>{api.get('/reports/admin/stats').then(r=>setStats(r.data)).catch(console.error);},[]);
 return <Layout admin><div className="eyebrow">DEPARTMENT / OVERVIEW</div><h1>City at a glance</h1><p className="muted">An overview of the reports submitted by citizens.</p>
 <div className="stats-grid four">{[['Total issues',stats?.total],['Received',stats?.received],['In progress',stats?.progress],['Resolved',stats?.resolved]].map(([label,value])=><div className="stat-card" key={label}><span>{label}</span><strong>{value ?? '—'}</strong><small>Live report count</small></div>)}</div>
 <div className="admin-columns"><section className="panel detail-panel"><h3>Issues by category</h3>{stats?.categories?.length?stats.categories.map(c=><div className="bar-row" key={c._id}><span>{c._id}</span><div className="bar-track"><i style={{width:`${Math.max(4,c.count/Math.max(...stats.categories.map(x=>x.count))*100)}%`}}/></div><b>{c.count}</b></div>):<p className="muted">No reports have been submitted yet.</p>}</section><section className="panel detail-panel"><h3>Issues by status</h3>{[['Received',stats?.received],['In progress',stats?.progress],['Resolved',stats?.resolved]].map(([s,n])=><div className="status-summary" key={s}><span className={`status ${s.toLowerCase().replace(' ','-')}`}>{s}</span><strong>{n??0}</strong></div>)}</section></div>
 <Link className="primary button" to="/admin/issues">View all issues →</Link></Layout>;
}

export function AdminIssues(){
 const [reports,setReports]=useState([]); const [filters,setFilters]=useState({status:'All',category:'All',ward:'',search:''});
 async function load(){const q=new URLSearchParams(Object.entries(filters).filter(([,v])=>v));const r=await api.get(`/reports/admin/all?${q}`);setReports(r.data.reports);}
 useEffect(()=>{load().catch(console.error);},[filters.status,filters.category]);
 return <Layout admin><div className="eyebrow">DEPARTMENT / REPORT REVIEW</div><h1>All issues</h1><p className="muted">Review reports, identify duplicates and keep citizens updated.</p><section className="panel filters"><label>Status<select value={filters.status} onChange={e=>setFilters({...filters,status:e.target.value})}><option>All</option><option>Received</option><option>In progress</option><option>Resolved</option></select></label><label>Category<select value={filters.category} onChange={e=>setFilters({...filters,category:e.target.value})}><option>All</option>{['Pothole','Garbage','Streetlight','Water','Drainage','Footpath','Other'].map(x=><option key={x}>{x}</option>)}</select></label><label>Ward search<input value={filters.ward} onChange={e=>setFilters({...filters,ward:e.target.value})} placeholder="Ward number or name"/></label><label>Title search<input value={filters.search} onChange={e=>setFilters({...filters,search:e.target.value})} placeholder="Search reports"/></label><button className="primary" onClick={()=>load()}>Apply filters</button></section>
 <section className="panel table-panel"><div className="table-title">{reports.length} issues</div><div className="table-scroll"><table><thead><tr><th>Title</th><th>Category</th><th>Priority</th><th>Ward</th><th>Status</th><th>Date</th></tr></thead><tbody>{reports.map(r=><tr key={r._id}><td><Link to={`/admin/issues/${r._id}`}>{r.title}</Link><small>{r.citizen?.name}</small></td><td>{r.category}</td><td>{r.priority}</td><td>{r.ward||r.address}</td><td><span className={`status ${r.status.toLowerCase().replace(' ','-')}`}>{r.status}</span></td><td>{new Date(r.createdAt).toLocaleDateString()}</td></tr>)}</tbody></table>{!reports.length&&<p className="empty">No matching reports.</p>}</div></section></Layout>;
}


export function AdminReportDetail(){
 const {id}=useParams();
 const [report,setReport]=useState(null);
 const [status,setStatus]=useState('');
 const [priority,setPriority]=useState('Medium');
 const [photo,setPhoto]=useState(null);
 const [note,setNote]=useState('');
 const [message,setMessage]=useState('');

 useEffect(()=>{
  api.get(`/reports/${id}`).then(r=>{
   setReport(r.data.report);
   setStatus(r.data.report.status);
   setPriority(r.data.report.priority);
  }).catch(e=>setMessage(e.response?.data?.message||'Unable to load report.'));
 },[id]);

 async function update(e){
  e.preventDefault();
  setMessage('');
  const data=new FormData();
  data.append('status',status);
  data.append('priority',priority);
  data.append('note',note);
  if(photo)data.append('completionPhoto',photo);

  try{
   const r=await api.patch(`/reports/${id}/status`,data);
   setReport(r.data.report);
   setMessage('Report updated. Citizen has been notified.');
  }catch(e){
   setMessage(e.response?.data?.message||'Could not update report.');
  }
 }

 if(!report)return <Layout admin><p>{message||'Loading report...'}</p></Layout>;

 return <Layout admin>
  <Link className="back-link" to="/admin/issues">← All issues</Link>
  <div className="eyebrow">DEPARTMENT / ISSUE DETAILS</div>
  <h1>{report.title}</h1>
  <p className="muted">
   Submitted {new Date(report.createdAt).toLocaleString()} · {report.citizen?.name} · {report.citizen?.email}
  </p>

  <div className="detail-grid">
   <div>
    <section className="panel detail-panel">
     <h3>Reported photos</h3>

     {report.photos?.length
      ? report.photos.map(p=><img className="wide-photo" key={p} src={imageUrl(p)} alt="Reported issue"/>)
      : <p className="muted">No photo provided.</p>
     }

     <h3>Description</h3>
     <p>{report.description}</p>

     <h3>Location</h3>
     <p>{report.address} {report.ward&&`· ${report.ward}`}</p>

     {/* GPS LOCATION LINK - NEW */}
     {report.latitude != null && report.longitude != null && (
      <a
       href={`https://www.google.com/maps?q=${report.latitude},${report.longitude}`}
       target="_blank"
       rel="noreferrer"
      >
       View location on Google Maps →
      </a>
     )}

    </section>
   </div>

   <aside>
    <section className="panel detail-panel">
     <h3>Manage resolution</h3>

     <form onSubmit={update}>
      <label>Status
       <select value={status} onChange={e=>setStatus(e.target.value)}>
        <option>Received</option>
        <option>In progress</option>
        <option>Resolved</option>
       </select>
      </label>

      <label>Priority
       <select value={priority} onChange={e=>setPriority(e.target.value)}>
        <option>Low</option>
        <option>Medium</option>
        <option>High</option>
       </select>
      </label>

      <label>Update note
       <textarea rows="3" value={note} onChange={e=>setNote(e.target.value)} placeholder="Add an update for the citizen"/>
      </label>

      <label className="upload-box">
       ＋
       <strong>Upload completion photo</strong>
       <small>Required before marking as resolved</small>
       <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setPhoto(e.target.files[0])}/>
      </label>

      {photo&&<small>{photo.name}</small>}

      {message&&<p className={message.includes('updated')?'success':'error'}>{message}</p>}

      <button className="primary full">Update status</button>
     </form>
    </section>

    <section className="panel detail-panel">
     <h3>Status history</h3>
     {report.timeline?.map((t,i)=>
      <p key={i}>
       <strong>{t.status}</strong>
       <small className="block muted">{new Date(t.changedAt).toLocaleString()}</small>
      </p>
     )}
    </section>
   </aside>
  </div>
 </Layout>;
}
